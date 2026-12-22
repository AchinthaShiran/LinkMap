import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExternalService, GraphView, WorkspaceSummary } from '@linkmap/api-contract';
import { WorkspaceRegistry } from '@linkmap/workspaces';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowHostsFor, createServer, WorkspaceHub } from '../src/index.js';

const TOKEN = 'test-token-0123456789';
const HOST = '127.0.0.1:4820';

/** A frontend in the workspace, and next to it a billing API and an unrelated tool that are not. */
function layout(root: string) {
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write('frontend/package.json', '{"name":"frontend","dependencies":{"react":"^19.0.0"}}');
  write(
    'frontend/src/invoices.js',
    "export const list = () => fetch('http://localhost:9100/billing/invoices');\n" +
      "export const plans = () => fetch('/api/plans/current');\n",
  );
  write('frontend/.env', 'DATABASE_URL=postgres://app:hunter2@db.local:5432/front\n');
  write('billing/package.json', '{"name":"billing"}');
  write('billing/.env', 'PORT=9100\n');
  write('billing/src/server.js', "app.get('/billing/invoices', handler);\n");
  write('tools/package.json', '{"name":"tools"}');
  write('tools/index.js', 'console.log(1);\n');
}

describe('APIs not in the workspace', () => {
  let app: FastifyInstance;
  let id: string;
  const home = mkdtempSync(join(tmpdir(), 'linkmap-unknown-'));
  const root = join(home, 'code');
  const hub = new WorkspaceHub(new WorkspaceRegistry(join(home, 'hub')));
  const api = (method: 'GET' | 'POST', url: string, body?: unknown) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { host: HOST, authorization: `Bearer ${TOKEN}` },
      ...(body === undefined ? {} : { payload: body as object }),
    });

  beforeAll(async () => {
    layout(root);
    app = await createServer({ hub, token: TOKEN, allowedHosts: allowHostsFor(4820) });
    id = (await api('POST', '/workspaces', { name: 'front' })).json<WorkspaceSummary>().id;
    await api('POST', `/w/${id}/projects`, { path: join(root, 'frontend') });
    await api('POST', `/w/${id}/scan`);
  });
  afterAll(async () => {
    await app.close();
    hub.close();
    rmSync(home, { recursive: true, force: true });
  });

  it('groups calls by API and suggests the folder that serves them', async () => {
    const services = (await api('GET', `/w/${id}/external`)).json<ExternalService[]>();
    const local = services.find((s) => s.id === 'unknown:localhost:9100');
    expect(local).toMatchObject({ category: 'unknown-api', name: 'API on localhost:9100' });
    expect(local?.suggestions?.map((s) => s.name)).toEqual(['billing']);
    expect(local?.suggestions?.[0]?.reasons.join(' ')).toContain('port 9100');
    const plans = services.find((s) => s.id === 'unknown:/api/plans');
    expect(plans?.uses).toHaveLength(1);
    expect(plans?.suggestions).toEqual([]);
  });

  it('lists the database from config without its password', async () => {
    const services = (await api('GET', `/w/${id}/external`)).json<ExternalService[]>();
    const db = services.find((s) => s.id === 'postgresql');
    expect(db).toMatchObject({ category: 'database', hosts: ['db.local:5432'] });
    expect(db?.uses[0]).toMatchObject({ how: 'config', path: '.env' });
    expect(JSON.stringify(services)).not.toContain('hunter2');
  });

  it('draws both on the map', async () => {
    const view = (await api('GET', `/w/${id}/graph`)).json<GraphView>();
    const ids = view.nodes.filter((n) => n.kind === 'external_service').map((n) => n.id);
    expect(ids).toEqual(
      expect.arrayContaining(['service:postgresql', 'service:unknown:localhost:9100']),
    );
  });
});
