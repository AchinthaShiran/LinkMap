import { join, resolve } from 'node:path';
import type { GraphView, NodeDetail, ReviewItem, WorkspaceResponse } from '@linkmap/api-contract';
import type { GraphNode } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowHostsFor, createServer } from '../src/index.js';

const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/shop');
const TOKEN = 'test-token-0123456789';
const HOST = '127.0.0.1:4820';

describe('daemon', () => {
  let app: FastifyInstance;
  const repo = new SqliteGraphRepository(':memory:');

  const api = (method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown, headers = {}) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { host: HOST, authorization: `Bearer ${TOKEN}`, ...headers },
      ...(body === undefined ? {} : { payload: body as object }),
    });

  beforeAll(async () => {
    repo.createWorkspace('shop');
    const indexer = new Indexer({
      repository: repo,
      plugins: [typescriptPlugin, reactHttpPlugin, expressPlugin],
      detectors: [reactDetector, expressDetector],
    });
    app = await createServer({
      repository: repo,
      indexer,
      token: TOKEN,
      allowedHosts: allowHostsFor(4820),
    });
    for (const name of ['web', 'api']) {
      expect((await api('POST', '/projects', { path: join(FIXTURE, name) })).statusCode).toBe(201);
    }
    expect((await api('POST', '/scan')).json()).toMatchObject({ indexed: 12, errors: [] });
  });
  afterAll(() => app.close());

  describe('security', () => {
    it('rejects requests without the token', async () => {
      expect((await api('GET', '/workspace', undefined, { authorization: '' })).statusCode).toBe(
        401,
      );
      expect(
        (await api('GET', '/workspace', undefined, { authorization: 'Bearer wrong' })).statusCode,
      ).toBe(401);
    });

    it('rejects foreign Host headers (DNS rebinding)', async () => {
      expect(
        (await api('GET', '/workspace', undefined, { host: 'evil.example:4820' })).statusCode,
      ).toBe(421);
    });

    it('rejects cross-origin requests', async () => {
      expect(
        (await api('GET', '/workspace', undefined, { origin: 'https://evil.example' })).statusCode,
      ).toBe(403);
      expect(
        (await api('GET', '/workspace', undefined, { origin: `http://${HOST}` })).statusCode,
      ).toBe(200);
    });

    it('validates input', async () => {
      expect((await api('GET', '/search')).statusCode).toBe(400);
      expect((await api('POST', '/projects', { path: 'Z:/does/not/exist' })).statusCode).toBe(404);
    });
  });

  it('reports the workspace', async () => {
    const ws = (await api('GET', '/workspace')).json<WorkspaceResponse>();
    expect(ws).toMatchObject({ name: 'shop', scanning: false });
    expect(ws.projects.map((p) => p.name).sort()).toEqual(['api', 'web']);
  });

  it('builds a system view with cross-project edges', async () => {
    const view = (await api('GET', '/graph')).json<GraphView>();
    expect(view.nodes.map((n) => n.kind)).toEqual(['project', 'project']);
    expect(view.edges).toMatchObject([{ kind: 'http_calls', count: 6 }]);
  });

  it('returns node detail, focus view, impact and trace', async () => {
    const [checkout] = (await api('GET', '/search?q=Checkout')).json<GraphNode[]>();
    const endpoint = (await api('GET', '/search?q=orders'))
      .json<GraphNode[]>()
      .find(
        (n) =>
          n.kind === 'endpoint' && n.props.fullPath === '/api/orders' && n.props.method === 'POST',
      )!;

    const detail = (await api('GET', `/nodes/${endpoint.id}`)).json<NodeDetail>();
    expect(detail.usedBy[0]?.evidence[0]?.rationale).toContain('POST /api/orders matches');

    const view = (await api('GET', `/graph?focus=${endpoint.id}`)).json<GraphView>();
    expect(view.nodes.length).toBeGreaterThan(3);

    const impact = (await api('GET', `/nodes/${endpoint.id}/impact`)).json();
    expect(impact.items.map((i: { node: GraphNode }) => i.node.name)).toContain('Checkout');

    const trace = (await api('GET', `/trace?from=${checkout!.id}&to=${endpoint.id}`)).json();
    expect(trace.steps.map((s: { node: GraphNode }) => s.node.name)).toEqual([
      'Checkout',
      'pay',
      'createOrder',
      'POST /',
    ]);
  });

  it('lists review items and applies decisions', async () => {
    const items = (await api('GET', '/review')).json<ReviewItem[]>();
    expect(items).toMatchObject([
      { status: 'unresolved', url: 'https://analytics.example.com/v1/events' },
    ]);
    const res = await api('POST', '/decisions', {
      referenceId: items[0]!.referenceId,
      targetNodeId: null,
    });
    expect(res.statusCode).toBe(204);
    expect((await api('GET', '/review')).json()).toEqual([]);
  });

  it('returns 404 for unknown nodes', async () => {
    expect((await api('GET', '/nodes/nope')).statusCode).toBe(404);
  });
});
