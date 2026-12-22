import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { GraphNode, GraphRepository, HttpCallReference } from '@linkmap/domain';
import { type EndpointTarget, normalizePath, suggestEndpoints } from '@linkmap/linker';

/** Two candidates this close in score count as a toss-up worth a second opinion. */
export const AMBIGUOUS_MARGIN = 0.15;
const CONTEXT_LINES = 10;
const MAX_CANDIDATES = 5;

export interface CandidateEndpoint {
  id: string;
  method: string;
  path: string;
  /** "project/file:line" */
  where: string;
  /** The line that declares the route, when it can be read. */
  routeLine?: string;
}

export interface UncertainCall {
  referenceId: string;
  /** `unmatched`: no endpoint looks like it; whoever answers must search for one. */
  kind: 'unresolved' | 'ambiguous' | 'unmatched' | 'likely';
  method?: string;
  url: string;
  /** "project/file:line" of the call. */
  where: string;
  /** Lines around the call, numbered. */
  context: string;
  candidates: CandidateEndpoint[];
  /** Hash of everything above; an answer for the same hash is not asked again. */
  inputHash: string;
}

export interface SelectOptions {
  /** Include calls that already have an answer for the same input (MCP agents may re-check). */
  includeAnswered?: boolean;
  /**
   * Also include calls no endpoint resembles (empty candidates). Only for agents that can
   * search the workspace; a single model call has nothing to choose from.
   */
  includeUnmatched?: boolean;
  /** Also offer linked calls with one clear but unconfirmed match, for a second opinion. */
  includeLikely?: boolean;
}

/**
 * Calls deterministic matching left open: no match but plausible endpoints, or two endpoints
 * scoring almost the same. Calls with a human decision, external calls and calls already
 * answered for the same input are left out.
 */
export function uncertainCalls(
  repo: GraphRepository,
  options: SelectOptions = {},
): UncertainCall[] {
  const decisions = repo.decisions();
  const answered = repo.aiSuggestions();
  const targets = endpointTargets(repo);
  const out: UncertainCall[] = [];
  const projects = new Map(repo.listProjects().map((p) => [p.id, p]));

  const add = (ref: HttpCallReference, kind: UncertainCall['kind'], ids: string[]) => {
    const candidates = ids.flatMap((id) => {
      const node = repo.getNode(id);
      return node ? [describeEndpoint(node, projects)] : [];
    });
    if (candidates.length === 0 && !(options.includeUnmatched && kind === 'unresolved')) return;
    const project = projects.get(ref.location.projectId);
    const call = {
      referenceId: ref.id,
      kind: candidates.length === 0 ? ('unmatched' as const) : kind,
      ...(ref.method ? { method: ref.method } : {}),
      url: ref.url,
      where: `${project?.name ?? '?'}/${ref.location.path}:${ref.location.startLine}`,
      context: project
        ? readLines(project.rootPath, ref.location.path, ref.location.startLine, CONTEXT_LINES) ||
          ref.snippet
        : ref.snippet,
      candidates,
    };
    const inputHash = hash(call);
    const previous = answered.get(ref.id);
    if (!options.includeAnswered && previous?.inputHash === inputHash) return;
    out.push({ ...call, inputHash });
  };

  for (const ref of repo.unresolvedReferences()) {
    if (ref.type !== 'http' || decisions.has(ref.id)) continue;
    if (normalizePath(ref.url).externalHost) continue;
    add(
      ref,
      'unresolved',
      suggestEndpoints(ref, targets).map((s) => s.nodeId),
    );
  }

  const refs = new Map(repo.allReferences().map((r) => [r.id, r]));
  const seen = new Set<string>();
  for (const node of repo.findNodes({})) {
    for (const edge of repo.edgesOf(node.id, 'out', ['http_calls'])) {
      if (edge.confidence !== 'inferred') continue;
      for (const ev of repo.evidenceFor(edge.id)) {
        const ref = ev.referenceId ? refs.get(ev.referenceId) : undefined;
        if (ref?.type !== 'http' || decisions.has(ref.id) || seen.has(ref.id)) continue;
        seen.add(ref.id);
        // Scores from the matcher only; an AI pick added to the list does not count.
        const scored = repo
          .candidatesFor(ref.id)
          .filter((c) => !c.rationale.startsWith('Suggested by AI'))
          .sort((a, b) => b.score - a.score);
        const [first, second] = scored;
        const toss = first && second && first.score - second.score < AMBIGUOUS_MARGIN;
        if (!toss && !options.includeLikely) continue;
        add(
          ref,
          toss ? 'ambiguous' : 'likely',
          scored.slice(0, MAX_CANDIDATES).map((c) => c.targetNodeId),
        );
      }
    }
  }
  return out;
}

export function endpointTargets(repo: GraphRepository): EndpointTarget[] {
  return repo.findNodes({ kind: 'endpoint' }).flatMap((n) => {
    const paths = (n.props.fullPaths as string[] | undefined) ?? [String(n.props.localPath ?? '')];
    return paths.map((path) => ({ nodeId: n.id, method: String(n.props.method ?? '*'), path }));
  });
}

function describeEndpoint(
  node: GraphNode,
  projects: Map<string, { name: string; rootPath: string }>,
): CandidateEndpoint {
  const project = projects.get(node.projectId);
  const loc = node.location;
  const routeLine =
    project && loc
      ? readLines(project.rootPath, loc.path, loc.startLine, 0).replace(/^\d+: /, '')
      : '';
  return {
    id: node.id,
    method: String(node.props.method ?? '*'),
    path: String(node.props.fullPath ?? node.props.localPath ?? node.name),
    where: `${project?.name ?? '?'}/${loc?.path ?? '?'}:${loc?.startLine ?? '?'}`,
    ...(routeLine ? { routeLine: routeLine.trim().slice(0, 300) } : {}),
  };
}

/** Numbered lines around `line`, from a file inside the project; empty when unreadable. */
export function readLines(root: string, path: string, line: number, around: number): string {
  const file = resolve(join(root, path));
  const rel = relative(resolve(root), file);
  if (rel.startsWith('..') || isAbsolute(rel) || !existsSync(file)) return '';
  try {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    const start = Math.max(1, line - around);
    const end = Math.min(lines.length, line + around);
    const out: string[] = [];
    for (let n = start; n <= end; n++) out.push(`${n}: ${(lines[n - 1] ?? '').slice(0, 240)}`);
    return out.join('\n');
  } catch {
    return '';
  }
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
}
