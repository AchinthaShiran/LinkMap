import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { GraphNode, GraphRepository } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import {
  createWorkspaceAt,
  DB_FILE,
  databasePath,
  WORKSPACE_DIR,
  WorkspaceRegistry,
} from '@linkmap/workspaces';

export { DETECTORS, makeIndexer, PLUGINS, WORKSPACE_DIR } from '@linkmap/workspaces';

export class CliError extends Error {}

/** Walks up from `start` to find the folder holding .linkmap, like git does for .git. */
export function findWorkspaceFolder(start: string): string | undefined {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, WORKSPACE_DIR, DB_FILE))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** Kept for callers that want the database file. */
export function findWorkspace(start: string): string | undefined {
  const folder = findWorkspaceFolder(start);
  return folder ? databasePath(folder) : undefined;
}

/**
 * Opens the workspace for this folder and makes sure it is in the registry, so
 * workspaces created before ADR-0006 appear in `linkmap serve` without extra steps.
 */
export function openWorkspace(cwd: string, explicit?: string): SqliteGraphRepository {
  const folder = explicit ? resolve(explicit) : findWorkspaceFolder(cwd);
  if (!folder || !existsSync(databasePath(folder))) {
    throw new CliError('No LinkMap workspace found here. Run `linkmap init` first.');
  }
  const repo = new SqliteGraphRepository(databasePath(folder));
  new WorkspaceRegistry().register(folder, repo.getWorkspace()?.name ?? basename(folder));
  return repo;
}

export function createWorkspace(dir: string, name: string): SqliteGraphRepository {
  const repo = createWorkspaceAt(dir, name);
  new WorkspaceRegistry().register(dir, name);
  return repo;
}

/**
 * Finds the node a user means: an id, an endpoint like "GET /api/orders",
 * an exact name, or a qualified name such as "src/api/orders.js#listOrders".
 */
export function resolveNode(repo: GraphRepository, query: string): GraphNode {
  const byId = repo.getNode(query);
  if (byId) return byId;

  const endpoint = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|\*)\s+(\/\S*)$/i.exec(query.trim());
  const candidates = endpoint
    ? repo
        .findNodes({ kind: 'endpoint' })
        .filter(
          (n) =>
            String(n.props.method) === endpoint[1]?.toUpperCase() &&
            (n.props.fullPaths as string[] | undefined)?.includes(endpoint[2] ?? ''),
        )
    : query.includes('#')
      ? repo
          .findNodes({})
          .filter((n) => n.qualifiedName === query || n.qualifiedName.endsWith(`/${query}`))
      : repo.findNodes({ name: query }).filter((n) => n.kind !== 'file');

  if (candidates.length === 1 && candidates[0]) return candidates[0];
  if (candidates.length === 0) {
    const hints = repo.searchNodes(query, 5).map((n) => `  ${describeNode(n)}`);
    throw new CliError(
      `Nothing named "${query}".${hints.length ? `\nDid you mean:\n${hints.join('\n')}` : ''}`,
    );
  }
  const list = candidates.slice(0, 10).map((n) => `  ${n.id}  ${describeNode(n)}`);
  throw new CliError(
    `"${query}" matches ${candidates.length} nodes. Use an id or qualified name:\n${list.join('\n')}`,
  );
}

export function describeNode(n: GraphNode): string {
  if (n.kind === 'endpoint') {
    return `endpoint ${n.props.method} ${n.props.fullPath ?? n.props.localPath}  (${location(n)})`;
  }
  return `${n.kind} ${n.name}  (${location(n)})`;
}

export function location(n: GraphNode): string {
  return n.location ? `${n.location.path}:${n.location.startLine}` : n.qualifiedName;
}
