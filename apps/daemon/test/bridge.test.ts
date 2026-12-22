import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SettingsStore } from '@linkmap/assistant';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/audit.js';
import { WorkspaceHub } from '../src/hub.js';
import { type RunningDaemon, startDaemon } from '../src/start.js';

const BRIDGE = resolve(import.meta.dirname, '../../../plugin/bridge/linkmap-bridge.mjs');

describe('Claude Code plugin bridge', () => {
  let home: string;
  let daemon: RunningDaemon;
  let wsId: string;
  let hub: WorkspaceHub;

  beforeAll(async () => {
    const root = mkdtempSync(join(tmpdir(), 'linkmap-bridge-'));
    home = join(root, 'home');
    process.env.LINKMAP_HOME = home;
    const code = join(root, 'shop');
    cpSync(resolve(import.meta.dirname, '../../../fixtures/shop'), code, { recursive: true });
    hub = new WorkspaceHub();
    daemon = await startDaemon({ hub, port: 0 });
    const call = (method: string, path: string, body?: unknown) =>
      fetch(`${daemon.url}/api/v1${path}`, {
        method,
        headers: {
          authorization: `Bearer ${daemon.token}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const ws = (await (await call('POST', '/workspaces', { name: 'shop' })).json()) as {
      id: string;
    };
    wsId = ws.id;
    const store = new SettingsStore(home);
    store.write({ ...store.read(), allowEdits: [ws.id] });
    for (const p of ['web', 'api'])
      await call('POST', `/w/${ws.id}/projects`, { path: join(code, p) });
    await call('POST', `/w/${ws.id}/scan`);
  });
  afterAll(async () => {
    await daemon.close();
    rmSync(home, { recursive: true, force: true });
  });

  const connect = async (answer?: 'accept' | 'decline') => {
    const client = new Client(
      { name: 'bridge-test', version: '1' },
      answer ? { capabilities: { elicitation: {} } } : {},
    );
    if (answer) {
      client.setRequestHandler(ElicitRequestSchema, async () =>
        answer === 'accept' ? { action: 'accept', content: {} } : { action: 'decline' },
      );
    }
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [BRIDGE],
        env: { ...process.env, LINKMAP_HOME: home, LINKMAP_BRIDGE_NO_LOCAL: '1' } as Record<
          string,
          string
        >,
      }),
    );
    return client;
  };

  it('passes tool calls to the running LinkMap and names the agent in the audit trail', async () => {
    const client = await connect();
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toContain('uncertain_links');
    const result = await client.callTool({ name: 'search', arguments: { query: 'orders' } });
    expect(JSON.stringify(result.content)).toContain('/api/orders');
    await client.close();
    const audit = new AuditLog(home);
    const entry = audit.list({ action: 'mcp.read.search' })[0];
    audit.close();
    expect(entry).toMatchObject({ actorKind: 'agent', actor: 'bridge-test' });
  });

  it('asks the agent for approval mid-call, through the bridge', async () => {
    const client = await connect('accept');
    const reference = hub.get(wsId).repo.unresolvedReferences()[0];
    expect(reference).toBeDefined();
    const result = await client.callTool({
      name: 'decide_link',
      arguments: { workspace: wsId, reference: reference?.id, endpoint: 'reject' },
    });
    expect(JSON.stringify(result.content)).toContain('Rejected');
    expect(
      hub
        .get(wsId)
        .repo.decisions()
        .get(reference?.id ?? '')?.targetNodeId,
    ).toBeNull();
    await client.close();
  });

  it('says how to start LinkMap when it is not running', async () => {
    const client = await connect();
    await daemon.close();
    await expect(client.listTools()).rejects.toThrow(/linkmap serve/);
    await client.close();
  });
});
