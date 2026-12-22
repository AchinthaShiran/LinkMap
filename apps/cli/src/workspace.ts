import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { GraphNode, GraphRepository } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';

export const WORKSPACE_DIR = '.linkmap';
const DB_FILE = 'workspace.db';

/** The default plugin set. This is the composition root for extractors. */
export const PLUGINS = [typescriptPlugin, reactHttpPlugin, expressPlugin];
export const DETECTORS = [reactDetector, expressDetector];

export class CliError extends Error {}

/** Walks up from `start` to find a .linkmap folder, like git does for .git. */
export function findWorkspace(start: string): string | undefined {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, WORKSPACE_DIR, DB_FILE))) return join(dir, WORKSPACE_DIR, DB_FILE);
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export function openWorkspace(cwd: string, explicit?: string): SqliteGraphRepository {
  const file = explicit ? join(resolve(explicit), WORKSPACE_DIR, DB_FILE) : findWorkspace(cwd);
  if (!file || !existsSync(file)) {
    throw new CliError('No LinkMap workspace found here. Run `linkmap init` first.');
  }
  return new SqliteGraphRepository(file);
}

export function createWorkspace(dir: string, name: string): SqliteGraphRepository {
  const repo = new SqliteGraphRepository(join(resolve(dir), WORKSPACE_DIR, DB_FILE));
  repo.createWorkspace(name);
  // The workspace holds code excerpts; keep it out of git wherever it lives.
  writeFileSync(join(resolve(dir), WORKSPACE_DIR, '.gitignore'), '*\n');
  return repo;
}

export function makeIndexer(repository: GraphRepository): Indexer {
  return new Indexer({ repository, plugins: PLUGINS, detectors: DETECTORS });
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
