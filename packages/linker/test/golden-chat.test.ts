import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { GraphNode } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { fastapiDetector, fastapiPlugin } from '@linkmap/plugin-fw-fastapi';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { pythonPlugin } from '@linkmap/plugin-lang-python';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { linkWorkspace } from '../src/index.js';

/** Golden graph for React -> FastAPI (fixtures/chat). Same bar as the shop fixture. */
const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/chat');
const expected = JSON.parse(readFileSync(join(FIXTURE, 'expected-links.json'), 'utf8')) as {
  endpoints: string[];
  http: { from: string; to: string }[];
  unresolved: string[];
};

describe('golden graph: chat (React + FastAPI)', () => {
  const repo = new SqliteGraphRepository(':memory:');
  const names = new Map<string, string>();

  beforeAll(async () => {
    repo.createWorkspace('chat');
    const indexer = new Indexer({
      repository: repo,
      plugins: [typescriptPlugin, reactHttpPlugin, pythonPlugin, fastapiPlugin],
      detectors: [reactDetector, fastapiDetector],
    });
    for (const name of ['web', 'api']) {
      names.set((await indexer.addProject(join(FIXTURE, name), name)).id, name);
    }
    const summary = await indexer.indexAll();
    expect(summary.errors).toEqual([]);
    linkWorkspace(repo);
  });

  const label = (n: GraphNode) =>
    n.kind === 'endpoint'
      ? `${names.get(n.projectId)}:${n.props.method} ${n.props.fullPath}`
      : `${names.get(n.projectId)}:${n.qualifiedName}`;

  it('detects the FastAPI project', () => {
    const api = repo.listProjects().find((p) => p.name === 'api');
    expect(api?.types).toEqual(['fastapi-service', 'python']);
  });

  it('composes full paths across include_router and APIRouter prefixes', () => {
    const paths = repo
      .findNodes({ kind: 'endpoint' })
      .map((n) => `${n.props.method} ${n.props.fullPath}`)
      .sort();
    expect(paths).toEqual(expected.endpoints);
  });

  it('matches every labelled frontend call and nothing else', () => {
    const actual: string[] = [];
    for (const node of repo.findNodes({})) {
      for (const edge of repo.edgesOf(node.id, 'out', ['http_calls'])) {
        const target = repo.getNode(edge.dst);
        if (target) actual.push(`${label(node)} -> ${label(target)}`);
      }
    }
    const wanted = expected.http.map((l) => `${l.from} -> ${l.to}`);
    expect({
      missing: wanted.filter((l) => !actual.includes(l)),
      extra: actual.filter((l) => !wanted.includes(l)),
    }).toEqual({ missing: [], extra: [] });
  });

  it('leaves the external call unresolved', () => {
    const urls = repo.unresolvedReferences().map((r) => (r.type === 'http' ? r.url : r.name));
    expect(urls).toEqual(expected.unresolved);
  });

  it('links endpoints to handlers', () => {
    const send = repo
      .findNodes({ kind: 'endpoint' })
      .find((n) => n.props.fullPath === '/api/v1/chat/{session_id}/messages')!;
    const handlers = repo.edgesOf(send.id, 'out', ['calls']).map((e) => repo.getNode(e.dst)?.name);
    expect(handlers).toEqual(['send_message']);
  });
});
