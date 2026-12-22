import {
  type Confidence,
  type Direction,
  type EdgeKind,
  type GraphEdge,
  type GraphNode,
  type GraphRepository,
  weakerConfidence,
} from '@linkmap/domain';

/** Edges that mean "src depends on dst". `contains` is structure, not dependency. */
export const DEPENDENCY_EDGES: EdgeKind[] = [
  'calls',
  'renders',
  'imports',
  'http_calls',
  'implements_endpoint',
];

export interface Reached {
  node: GraphNode;
  depth: number;
  /** Weakest confidence along the path that reached it. */
  confidence: Confidence;
  via: GraphEdge;
}

export interface TraverseOptions {
  maxDepth?: number;
  kinds?: EdgeKind[];
}

/**
 * Breadth-first walk. 'out' gives downstream dependencies, 'in' gives upstream
 * dependants (what could be affected by changing the start node).
 */
export function traverse(
  repo: GraphRepository,
  startId: string,
  direction: Direction,
  options: TraverseOptions = {},
): Reached[] {
  const maxDepth = options.maxDepth ?? 10;
  const kinds = options.kinds ?? DEPENDENCY_EDGES;
  const best = new Map<string, Reached>();
  let frontier: { id: string; confidence: Confidence }[] = [
    { id: startId, confidence: 'confirmed' },
  ];

  for (let depth = 1; depth <= maxDepth && frontier.length > 0; depth++) {
    const next: typeof frontier = [];
    for (const { id, confidence } of frontier) {
      for (const edge of repo.edgesOf(id, direction, kinds)) {
        const otherId = direction === 'out' ? edge.dst : edge.src;
        if (otherId === startId || best.has(otherId)) continue;
        const node = repo.getNode(otherId);
        if (!node) continue;
        const reached = {
          node,
          depth,
          confidence: weakerConfidence(confidence, edge.confidence),
          via: edge,
        };
        best.set(otherId, reached);
        next.push({ id: otherId, confidence: reached.confidence });
      }
    }
    frontier = next;
  }
  return [...best.values()];
}

export interface PathStep {
  node: GraphNode;
  /** Edge used to arrive at this node; undefined for the first step. */
  via?: GraphEdge;
}

/** Shortest dependency path from one node to another, following edges forward. */
export function findPath(
  repo: GraphRepository,
  fromId: string,
  toId: string,
  options: TraverseOptions = {},
): PathStep[] | undefined {
  const kinds = options.kinds ?? DEPENDENCY_EDGES;
  const maxDepth = options.maxDepth ?? 20;
  const cameFrom = new Map<string, GraphEdge | null>([[fromId, null]]);
  let frontier = [fromId];

  for (let depth = 0; depth < maxDepth && frontier.length > 0 && !cameFrom.has(toId); depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const edge of repo.edgesOf(id, 'out', kinds)) {
        if (cameFrom.has(edge.dst)) continue;
        cameFrom.set(edge.dst, edge);
        next.push(edge.dst);
      }
    }
    frontier = next;
  }
  if (!cameFrom.has(toId)) return undefined;

  const steps: PathStep[] = [];
  for (let id: string | undefined = toId; id !== undefined; ) {
    const node = repo.getNode(id);
    if (!node) return undefined;
    const via: GraphEdge | undefined = cameFrom.get(id) ?? undefined;
    steps.unshift(via ? { node, via } : { node });
    id = via?.src;
  }
  return steps;
}
