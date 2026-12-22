import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { GraphNode } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { linkWorkspace } from '../src/index.js';

/**
 * Golden-graph benchmark (plan section 11): fixtures/shop has hand-labeled links.
 * Phase 1 exit bar: precision >= 0.9 and recall >= 0.8 on frontend->backend HTTP edges.
 */
const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/shop');
const expected = JSON.parse(readFileSync(join(FIXTURE, 'expected-links.json'), 'utf8')) as {
  http: { from: string; to: string }[];
  unresolved: string[];
};

describe('golden graph: shop', () => {
  const repo = new SqliteGraphRepository(':memory:');
  const projectNames = new Map<string, string>();

  beforeAll(async () => {
    repo.createWorkspace('shop');
    const indexer = new Indexer({
      repository: repo,
      plugins: [typescriptPlugin, reactHttpPlugin, expressPlugin],
      detectors: [reactDetector, expressDetector],
    });
    for (const name of ['web', 'api']) {
      const p = await indexer.addProject(join(FIXTURE, name), name);
      projectNames.set(p.id, name);
    }
    await indexer.indexAll();
    linkWorkspace(repo);
  });

  const label = (n: GraphNode) =>
    n.kind === 'endpoint'
      ? `${projectNames.get(n.projectId)}:${n.props.method} ${n.props.fullPath}`
      : `${projectNames.get(n.projectId)}:${n.qualifiedName}`;

  function actualHttpLinks(): string[] {
    const links: string[] = [];
    for (const node of repo.findNodes({})) {
      for (const edge of repo.edgesOf(node.id, 'out', ['http_calls'])) {
        const target = repo.getNode(edge.dst);
        if (target) links.push(`${label(node)} -> ${label(target)}`);
      }
    }
    return links.sort();
  }

  it('composes express paths across router mounts', () => {
    const paths = repo
      .findNodes({ kind: 'endpoint' })
      .map((n) => `${n.props.method} ${n.props.fullPath}`)
      .sort();
    expect(paths).toEqual([
      'DELETE /api/orders/:orderId',
      'GET /api/orders',
      'GET /api/orders/:id',
      'GET /api/products/:id',
      'GET /health',
      'POST /api/orders',
      'POST /api/payments/intent',
    ]);
  });

  it('meets the precision and recall bar', () => {
    const actual = new Set(actualHttpLinks());
    const wanted = expected.http.map((l) => `${l.from} -> ${l.to}`);
    const correct = wanted.filter((l) => actual.has(l));
    const precision = actual.size ? correct.length / actual.size : 0;
    const recall = correct.length / wanted.length;
    expect({
      missing: wanted.filter((l) => !actual.has(l)),
      extra: [...actual].filter((l) => !wanted.includes(l)),
    }).toEqual({ missing: [], extra: [] });
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.8);
  });

  it('leaves third-party calls unresolved', () => {
    const urls = repo.unresolvedReferences().map((r) => (r.type === 'http' ? r.url : r.name));
    expect(urls).toEqual(expected.unresolved);
  });

  it('links endpoints to their handlers and components to what they render', () => {
    const getOrder = repo
      .findNodes({ kind: 'endpoint' })
      .find((n) => n.props.fullPath === '/api/orders/:id')!;
    const handlers = repo
      .edgesOf(getOrder.id, 'out', ['calls'])
      .map((e) => repo.getNode(e.dst)?.qualifiedName);
    expect(handlers).toEqual(['src/controllers/orders.js#getOrder']);

    const checkout = repo.findNodes({ name: 'Checkout' })[0]!;
    const rendered = repo
      .edgesOf(checkout.id, 'out', ['renders'])
      .map((e) => repo.getNode(e.dst)?.name);
    expect(rendered).toEqual(['CartSummary']);
  });
});
