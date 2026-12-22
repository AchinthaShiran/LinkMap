import type {
  GraphEdge,
  GraphNode,
  GraphRepository,
  HttpCallReference,
  Project,
} from '@linkmap/domain';
import type { UncertainCall } from '@linkmap/link-check';
import { normalizePath } from '@linkmap/linker';
import { FileAccessError } from './files.js';

/**
 * Why items in LinkMap's review list are not offered to the agent: picks waiting for a person,
 * calls to outside services, and calls no endpoint resembles. Empty when nothing else waits.
 */
export function reviewBreakdown(repo: GraphRepository, offered: ReadonlySet<string>): string {
  const waiting = new Map<string, HttpCallReference>();
  for (const ref of repo.unresolvedReferences()) if (ref.type === 'http') waiting.set(ref.id, ref);
  const refs = new Map(repo.allReferences().map((r) => [r.id, r]));
  for (const node of repo.findNodes({})) {
    for (const edge of repo.edgesOf(node.id, 'out', ['http_calls'])) {
      if (edge.confidence !== 'inferred') continue;
      for (const ev of repo.evidenceFor(edge.id)) {
        const ref = ev.referenceId ? refs.get(ev.referenceId) : undefined;
        if (ref?.type === 'http') waiting.set(ref.id, ref);
      }
    }
  }
  const ai = repo.aiSuggestions();
  const hosts = new Set<string>();
  let picked = 0;
  let outside = 0;
  let unmatched = 0;
  for (const ref of waiting.values()) {
    if (offered.has(ref.id)) continue;
    const host = normalizePath(ref.url).externalHost;
    if (host) {
      outside++;
      hosts.add(host);
    } else if (ai.has(ref.id)) picked++;
    else unmatched++;
  }
  const lines = [
    picked &&
      `- ${picked} already have a pick (from an AI check or an agent) waiting for the user to confirm or change in LinkMap's review list.`,
    outside &&
      `- ${outside} call outside services (${[...hosts].slice(0, 5).join(', ')}${hosts.size > 5 ? ', …' : ''}). The user can ignore a service there, or leave them.`,
    unmatched &&
      `- ${unmatched} have no endpoint in the workspace that looks like them, so there is nothing to choose between. The user can link them by hand or ignore them.`,
  ].filter((l): l is string => Boolean(l));
  return lines.length ? `Still in LinkMap's review list:\n${lines.join('\n')}` : '';
}

export function projectNames(repo: GraphRepository): Map<string, string> {
  return new Map(repo.listProjects().map((p: Project) => [p.id, p.name]));
}

export function label(n: GraphNode): string {
  return n.kind === 'endpoint'
    ? String(n.props.fullPath ? `${n.props.method} ${n.props.fullPath}` : n.name)
    : n.name;
}

export function describeNode(n: GraphNode, projects: ReadonlyMap<string, string>): string {
  const where = n.location ? ` at ${n.location.path}:${n.location.startLine}` : '';
  return `${n.kind} ${label(n)} [${projects.get(n.projectId) ?? n.projectId}]${where} (id ${n.id})`;
}

export function describeEdge(
  repo: GraphRepository,
  e: GraphEdge,
  direction: 'out' | 'in',
  projects: ReadonlyMap<string, string>,
): string {
  const other = repo.getNode(direction === 'out' ? e.dst : e.src);
  const head = `- ${e.kind} ${other ? describeNode(other, projects) : '(missing node)'}, ${e.confidence}`;
  const evidence = repo
    .evidenceFor(e.id)
    .slice(0, 2)
    .map((ev) => {
      const at = ev.location ? `${ev.location.path}:${ev.location.startLine}` : '';
      return `    evidence ${at}${ev.snippet ? `: ${ev.snippet.replace(/\s+/g, ' ').slice(0, 160)}` : ''}`;
    });
  return [head, ...evidence].join('\n');
}

/** A node by id, exact name or endpoint ("GET /api/x"), else the best search hit. */
export function findNode(repo: GraphRepository, key: string): GraphNode {
  const byId = repo.getNode(key);
  if (byId) return byId;
  const lower = key.trim().toLowerCase();
  const hits = repo.searchNodes(key, 20);
  const exact = hits.find(
    (n) => n.name.toLowerCase() === lower || label(n).toLowerCase() === lower,
  );
  const found = exact ?? hits[0];
  if (!found) throw new FileAccessError(`No node matches "${key}". Use search first.`);
  return found;
}

/** The uncertain calls as text for an agent: code around each call and its candidates. */
const KIND_NOTE: Record<UncertainCall['kind'], string> = {
  unresolved: 'no exact match',
  ambiguous: 'several endpoints score alike',
  unmatched: 'no endpoint looks like it',
  likely: 'one endpoint matches, not yet confirmed: check it is the right one',
};

export function renderCalls(calls: UncertainCall[], limit: number): string {
  const shown = calls.slice(0, limit);
  const body = shown
    .map((c) =>
      [
        `reference ${c.referenceId} (${KIND_NOTE[c.kind]})`,
        `  ${c.method ?? 'method unknown'} ${c.url} at ${c.where}`,
        ...c.context.split('\n').map((l) => `    ${l}`),
        ...(c.kind === 'unmatched'
          ? [
              '  candidates: none look like it. Use search (e.g. the last path segment, or "POST /api/…") and read_file to find the endpoint it reaches, then suggest_link with that endpoint id. If the code is a third-party API or dead code, suggest "none".',
            ]
          : ['  candidates:']),
        ...c.candidates.map(
          (e) =>
            `  - ${e.id}: ${e.method} ${e.path} at ${e.where}${e.routeLine ? ` | ${e.routeLine}` : ''}`,
        ),
      ].join('\n'),
    )
    .join('\n\n');
  const more =
    calls.length > shown.length
      ? `\n\n${calls.length - shown.length} more; raise limit to see them.`
      : '';
  return body + more;
}
