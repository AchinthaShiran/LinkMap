import type { GraphNode } from '@linkmap/domain';
import { moduleCandidates, resolveRelative } from './paths.js';

const CALLABLE = new Set(['function', 'component', 'class']);

/** Lookups over all nodes, built once per link pass. */
export class NodeIndex {
  private readonly byFile = new Map<string, GraphNode[]>();
  private readonly fileNodes = new Map<string, GraphNode>();
  private readonly callablesByName = new Map<string, GraphNode[]>();
  readonly endpoints: GraphNode[] = [];

  constructor(nodes: readonly GraphNode[]) {
    for (const node of nodes) {
      const path = node.location?.path;
      if (!path) continue;
      const key = fileKey(node.projectId, path);
      if (node.kind === 'file') this.fileNodes.set(key, node);
      else push(this.byFile, key, node);
      if (node.kind === 'endpoint') this.endpoints.push(node);
      if (CALLABLE.has(node.kind))
        push(this.callablesByName, fileKey(node.projectId, node.name), node);
    }
  }

  fileNode(projectId: string, path: string): GraphNode | undefined {
    return this.fileNodes.get(fileKey(projectId, path));
  }

  allFileNodes(): GraphNode[] {
    return [...this.fileNodes.values()];
  }

  /** Resolves an import specifier from a file to the indexed file it points at. */
  resolveModule(projectId: string, fromFile: string, specifier: string): string | undefined {
    const base = resolveRelative(fromFile, specifier);
    if (base === undefined) return undefined;
    return moduleCandidates(base).find((p) => this.fileNodes.has(fileKey(projectId, p)));
  }

  /** A function, component or class with this name declared in the file. */
  callableIn(projectId: string, path: string, name: string): GraphNode | undefined {
    return this.byFile
      .get(fileKey(projectId, path))
      ?.find((n) => CALLABLE.has(n.kind) && n.name === name);
  }

  /** The callable with this name in the project, or undefined when there are none or several. */
  uniqueCallable(projectId: string, name: string, ownerType?: string): GraphNode | undefined {
    const found = this.callablesByName.get(fileKey(projectId, name)) ?? [];
    if (found.length === 1) return found[0];
    if (!ownerType) return undefined;
    // Same-named methods: keep the one declared on the receiver's type, if exactly one is.
    const owned = found.filter((n) => n.qualifiedName.endsWith(`#${ownerType}.${name}`));
    return owned.length === 1 ? owned[0] : undefined;
  }
}

function fileKey(projectId: string, path: string): string {
  return `${projectId}\u0000${path}`;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
