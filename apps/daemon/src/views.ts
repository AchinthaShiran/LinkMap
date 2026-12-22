import type { CrossLink, GraphView, RelatedNode, ReviewItem } from '@linkmap/api-contract';
import type {
  Direction,
  GraphEdge,
  GraphNode,
  GraphRepository,
  PendingAction,
} from '@linkmap/domain';
import { DEPENDENCY_EDGES, traverse } from '@linkmap/graph-engine';
import {
  type EndpointTarget,
  linkWorkspace,
  normalizePath,
  suggestEndpoints,
} from '@linkmap/linker';
import { applyEdit } from '@linkmap/mcp-server';
import { Conflict, NotFound } from './errors.js';

const MAX_VIEW_NODES = 300;

export function related(repo: GraphRepository, id: string, direction: Direction): RelatedNode[] {
  return repo
    .edgesOf(id, direction)
    .filter((e) => e.kind !== 'contains')
    .flatMap((edge) => {
      const other = repo.getNode(direction === 'out' ? edge.dst : edge.src);
      return other ? [{ edge, node: other, evidence: repo.evidenceFor(edge.id) }] : [];
    });
}

/** One node per project, edges summed between projects. */
export function systemView(repo: GraphRepository): GraphView {
  const projects = repo.listProjects();
  const nodes: GraphNode[] = projects.map((p) => ({
    id: p.id,
    projectId: p.id,
    kind: 'project',
    name: p.name,
    qualifiedName: p.rootPath,
    props: { types: p.types },
  }));
  const counts = new Map<string, GraphEdge & { count: number }>();
  for (const n of repo.findNodes({})) {
    for (const e of repo.edgesOf(n.id, 'out', DEPENDENCY_EDGES)) {
      const target = repo.getNode(e.dst);
      if (!target || target.projectId === n.projectId) continue;
      const key = `${n.projectId}>${target.projectId}>${e.kind}`;
      const existing = counts.get(key);
      if (existing) existing.count++;
      else
        counts.set(key, {
          id: key,
          src: n.projectId,
          dst: target.projectId,
          kind: e.kind,
          confidence: e.confidence,
          props: {},
          count: 1,
        });
    }
  }
  return { nodes, edges: [...counts.values()] };
}

/** Every dependency edge from a node in one repository to a node in another. */
export function crossLinks(repo: GraphRepository, from: string, to: string): CrossLink[] {
  const links: CrossLink[] = [];
  for (const node of repo.findNodes({})) {
    if (node.projectId !== from) continue;
    for (const edge of repo.edgesOf(node.id, 'out', DEPENDENCY_EDGES)) {
      const target = repo.getNode(edge.dst);
      if (target?.projectId === to) links.push({ edge, from: node, to: target });
    }
  }
  return links.sort((a, b) => a.to.name.localeCompare(b.to.name));
}

/** Neighbourhood of a node, both directions, without structural edges. */
export function focusView(repo: GraphRepository, centre: GraphNode, depth: number): GraphView {
  const ids = new Set([centre.id]);
  for (const direction of ['out', 'in'] as const) {
    for (const r of traverse(repo, centre.id, direction, { maxDepth: depth })) {
      if (ids.size >= MAX_VIEW_NODES) break;
      ids.add(r.node.id);
    }
  }
  const nodes = [...ids].flatMap((id) => repo.getNode(id) ?? []);
  const edges = nodes.flatMap((n) =>
    repo.edgesOf(n.id, 'out', DEPENDENCY_EDGES).filter((e) => ids.has(e.dst)),
  );
  return { nodes, edges, focus: centre.id };
}

export function endpointTargets(repo: GraphRepository): EndpointTarget[] {
  return repo.findNodes({ kind: 'endpoint' }).flatMap((n) => {
    const paths = (n.props.fullPaths as string[] | undefined) ?? [String(n.props.localPath ?? '')];
    return paths.map((path) => ({ nodeId: n.id, method: String(n.props.method ?? '*'), path }));
  });
}

/** Runs an agent action a person approved in LinkMap. Edits are re-checked against the file. */
export async function runApproved(repo: GraphRepository, action: PendingAction): Promise<string> {
  const p = action.payload;
  if (action.kind === 'decide_link') {
    const target = p.endpoint === 'reject' ? null : String(p.endpoint);
    if (target && repo.getNode(target)?.kind !== 'endpoint')
      throw new NotFound(`No endpoint ${target}`);
    repo.saveDecision({
      referenceId: String(p.reference),
      targetNodeId: target,
      decidedAt: new Date().toISOString(),
    });
    linkWorkspace(repo);
    return target ? `Confirmed: ${action.summary}.` : `Rejected: ${action.summary}.`;
  }
  try {
    return await applyEdit(repo.listProjects(), {
      repository: String(p.repository),
      path: String(p.path),
      ...(typeof p.oldText === 'string' ? { oldText: p.oldText } : {}),
      newText: String(p.newText ?? ''),
    });
  } catch (error) {
    throw new Conflict(
      `Could not ${action.summary}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function reviewItems(repo: GraphRepository): ReviewItem[] {
  const items: ReviewItem[] = [];
  const answers = repo.aiSuggestions();
  const aiFor = (referenceId: string): Pick<ReviewItem, 'ai'> => {
    const a = answers.get(referenceId);
    return a
      ? {
          ai: {
            choice: a.targetNodeId,
            confidence: a.confidence,
            reason: a.reason,
            model: a.model,
            by: a.producer,
          },
        }
      : {};
  };
  const endpoints = endpointTargets(repo);
  for (const ref of repo.unresolvedReferences()) {
    if (ref.type !== 'http') continue;
    const host = normalizePath(ref.url).externalHost;
    items.push({
      ...(host ? { host } : {}),
      suggestions: host
        ? []
        : suggestEndpoints(ref, endpoints).flatMap((s) => {
            const node = repo.getNode(s.nodeId);
            return node ? [{ node, score: s.score }] : [];
          }),
      referenceId: ref.id,
      ...aiFor(ref.id),
      status: 'unresolved',
      from: repo.getNode(ref.fromNodeId),
      ...(ref.method ? { method: ref.method } : {}),
      url: ref.url,
      location: ref.location,
      snippet: ref.snippet,
      candidates: [],
    });
  }
  const refs = new Map(repo.allReferences().map((r) => [r.id, r]));
  for (const n of repo.findNodes({})) {
    for (const edge of repo.edgesOf(n.id, 'out', ['http_calls'])) {
      if (edge.confidence !== 'inferred') continue;
      for (const ev of repo.evidenceFor(edge.id)) {
        const ref = ev.referenceId ? refs.get(ev.referenceId) : undefined;
        if (ref?.type !== 'http') continue;
        items.push({
          referenceId: ref.id,
          ...aiFor(ref.id),
          status: 'inferred',
          from: n,
          ...(ref.method ? { method: ref.method } : {}),
          url: ref.url,
          location: ref.location,
          snippet: ref.snippet,
          rationale: ev.rationale,
          suggestions: [],
          candidates: repo
            .candidatesFor(ref.id)
            .map((c) => ({ ...c, node: repo.getNode(c.targetNodeId) })),
        });
      }
    }
  }
  return items;
}
