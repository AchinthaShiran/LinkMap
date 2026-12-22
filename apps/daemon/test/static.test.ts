import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowHostsFor, createServer } from '../src/index.js';

const HOST = '127.0.0.1:4821';

describe('daemon static files', () => {
  let app: FastifyInstance;
  let errors: unknown[];

  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'linkmap-static-'));
    const webRoot = join(dir, 'web');
    mkdirSync(webRoot);
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>LinkMap</title>');
    writeFileSync(join(dir, 'secret.txt'), 'top secret');
    const repo = new SqliteGraphRepository(':memory:');
    app = await createServer({
      repository: repo,
      indexer: new Indexer({ repository: repo, plugins: [], detectors: [] }),
      token: 'test-token-0123456789',
      allowedHosts: allowHostsFor(4821),
      webRoot,
    });
    errors = [];
    app.addHook('onError', async (_req, _reply, error) => {
      errors.push(error);
    });
  });
  afterAll(() => app.close());

  const get = (url: string) => app.inject({ method: 'GET', url, headers: { host: HOST } });

  it('serves the app for client-side routes', async () => {
    const res = await get('/nodes/abc');
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('LinkMap');
  });

  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%5csecret.txt'])(
    'never serves files outside the web root: %s',
    async (url) => {
      const res = await get(url);
      expect(res.body).not.toContain('top secret');
      expect(res.statusCode, `${url}: ${res.body} ${String(errors.at(-1))}`).toBeLessThan(500);
    },
  );

  it('rejects oversized request bodies with 413', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: { host: HOST, authorization: 'Bearer test-token-0123456789' },
      payload: { path: 'a'.repeat(70_000) },
    });
    expect(res.statusCode).toBe(413);
  });
});
