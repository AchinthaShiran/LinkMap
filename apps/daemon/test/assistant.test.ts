import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type {
  AssistantInfo,
  ChatEvent,
  LinkCheckEvent,
  LinkCheckStatus,
  WorkspaceSummary,
} from '@linkmap/api-contract';
import {
  type ModelEvent,
  type ModelProvider,
  type ModelTurn,
  SettingsStore,
} from '@linkmap/assistant';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { databasePath, WorkspaceRegistry } from '@linkmap/workspaces';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowHostsFor, createServer, WorkspaceHub } from '../src/index.js';

const TOKEN = 'test-token-0123456789';
const MCP_KEY = 'k'.repeat(43);

/** Plays back one scripted reply per model call. */
let script: ((turn: ModelTurn) => ModelEvent[])[] = [];
let ready = true;
const fakeProvider = (): ModelProvider => ({
  id: 'anthropic',
  label: 'Fake',
  model: 'fake',
  status: async () => ({
    ready,
    summary: ready ? 'ok' : 'No key',
    problems: ready ? [] : ['Set ANTHROPIC_API_KEY.'],
  }),
  async *stream(turn) {
    const step = script.shift();
    if (!step) throw new Error('script ran out');
    yield* step(turn);
  },
});

const launched: string[][] = [];
let antInstalled = true;
const launch = async (command: string, args: string[]) => {
  if (!antInstalled) throw Object.assign(new Error('spawn ant ENOENT'), { code: 'ENOENT' });
  launched.push([command, ...args]);
};

const claudeCalls: string[][] = [];
let claudeHasLinkmap = false;
const claude = async (args: string[]) => {
  claudeCalls.push(args);
  if (args[1] === 'get') return { code: claudeHasLinkmap ? 0 : 1, output: '' };
  if (args[1] === 'add') claudeHasLinkmap = true;
  return { code: 0, output: '' };
};

describe('assistant routes', () => {
  let app: FastifyInstance;
  let url: string;
  let host: string;
  let wsId: string;
  const home = mkdtempSync(join(tmpdir(), 'linkmap-assist-'));
  const code = mkdtempSync(join(tmpdir(), 'linkmap-assist-code-'));
  const hub = new WorkspaceHub(new WorkspaceRegistry(home));
  const settings = new SettingsStore(home);

  const call = (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
    fetch(`${url}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const chat = async (text: string): Promise<ChatEvent[]> => {
    const res = await call('POST', `/w/${wsId}/assistant/chat`, {
      messages: [{ role: 'user', parts: [{ type: 'text', text }] }],
    });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const raw = await res.text();
    return raw
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice(6)) as ChatEvent);
  };

  beforeAll(async () => {
    cpSync(resolve(import.meta.dirname, '../../../fixtures/shop'), code, { recursive: true });
    const allowedHosts: string[] = [];
    app = await createServer({
      hub,
      token: TOKEN,
      mcpKey: MCP_KEY,
      allowedHosts,
      assistant: {
        settings,
        createProvider: fakeProvider,
        launch,
        claude,
        cliPath: () => 'D:/linkmap/linkmap.mjs',
      },
    });
    await app.listen({ host: '127.0.0.1', port: 0 });
    const { port } = app.server.address() as AddressInfo;
    allowedHosts.push(...allowHostsFor(port));
    url = `http://127.0.0.1:${port}`;
    host = `127.0.0.1:${port}`;
    wsId = (
      (await (await call('POST', '/workspaces', { name: 'shop' })).json()) as WorkspaceSummary
    ).id;
    for (const name of ['web', 'api'])
      await call('POST', `/w/${wsId}/projects`, { path: join(code, name) });
    await call('POST', `/w/${wsId}/scan`);
  });
  afterAll(() => app.close());

  it('serves MCP over HTTP only with the session token', async () => {
    const connect = async (token: string) => {
      const client = new Client({ name: 'test', version: '1' });
      const transport = new StreamableHTTPClientTransport(new URL(`${url}/api/v1/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      });
      await client.connect(transport);
      return client;
    };
    await expect(connect('wrong')).rejects.toThrow();
    // The lasting MCP key opens the MCP endpoint and nothing else.
    await (await connect(MCP_KEY)).close();
    const other = await fetch(`${url}/api/v1/workspaces`, {
      headers: { authorization: `Bearer ${MCP_KEY}` },
    });
    expect(other.status).toBe(401);
    const client = await connect(TOKEN);
    const result = await client.callTool({ name: 'list_workspaces', arguments: {} });
    expect(JSON.stringify(result.content)).toContain('shop');
    await client.close();
    // The call is in the audit trail as an agent's; stateless HTTP names it by its User-Agent.
    const trail = (await (await call('GET', '/audit?action=mcp.read.')).json()) as {
      action: string;
      actorKind: string;
      actor: string;
    }[];
    expect(trail[0]).toMatchObject({
      action: 'mcp.read.list_workspaces',
      actorKind: 'agent',
      actor: 'node',
    });
  });

  it('saves settings without secrets and reports provider status', async () => {
    const res = await call('PUT', '/assistant', {
      provider: 'ollama',
      models: { ollama: 'qwen3' },
      allowEdits: [wsId, 'not-a-workspace'],
      apiKey: 'should-not-be-stored',
    });
    const info = (await res.json()) as AssistantInfo;
    expect(info.settings).toMatchObject({
      provider: 'ollama',
      models: { ollama: 'qwen3' },
      allowEdits: [wsId],
    });
    expect(info.providers.map((p) => p.id)).toEqual(['anthropic', 'vertex', 'gemini', 'ollama']);
    expect(info.mcpUrl).toBe(`http://${host}/api/v1/mcp`);
    expect(readFileSync(settings.file, 'utf8')).not.toContain('should-not-be-stored');
  });

  it('saves credentials without ever returning a secret', async () => {
    const res = await call('PUT', '/assistant/credentials', {
      values: { ANTHROPIC_API_KEY: 'sk-test-abcd9876', GOOGLE_CLOUD_LOCATION: 'global' },
    });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('sk-test-abcd9876');
    const info = JSON.parse(text) as AssistantInfo;
    const anthropic = info.providers.find((p) => p.id === 'anthropic');
    expect(anthropic?.env[0]).toMatchObject({ source: 'linkmap', preview: '…9876' });
    expect((await call('PUT', '/assistant/credentials', { values: { PATH: 'x' } })).status).toBe(
      400,
    );
    await call('PUT', '/assistant/credentials', {
      values: { ANTHROPIC_API_KEY: null, GOOGLE_CLOUD_LOCATION: null },
    });
  });

  it('streams an answer that used the map', async () => {
    script = [
      () => [
        {
          type: 'end',
          stopReason: 'tool_use',
          message: {
            role: 'assistant',
            parts: [{ type: 'tool_call', id: 't1', name: 'search', input: { query: 'orders' } }],
          },
        },
      ],
      (turn) => {
        const result = turn.messages.at(-1)?.parts[0];
        const text = result?.type === 'tool_result' ? result.text : '';
        return [
          { type: 'text', text: text.includes('/orders') ? 'Found /orders.' : 'Nothing.' },
          {
            type: 'end',
            stopReason: 'end_turn',
            message: { role: 'assistant', parts: [{ type: 'text', text: 'x' }] },
          },
        ];
      },
    ];
    const events = await chat('where are orders?');
    expect(events.map((e) => e.type)).toEqual(['tool', 'tool_result', 'text', 'done']);
    expect(events[2]).toEqual({ type: 'text', text: 'Found /orders.' });
  });

  it('proposes an edit, and applies it only when edits are allowed', async () => {
    const file = join(code, 'api/package.json');
    const before = readFileSync(file, 'utf8');
    const oldText = before.split('\n')[0] as string;
    script = [
      () => [
        {
          type: 'end',
          stopReason: 'tool_use',
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'tool_call',
                id: 'e1',
                name: 'edit_file',
                input: {
                  repository: 'api',
                  path: 'package.json',
                  old_text: oldText,
                  new_text: `${oldText} `,
                },
              },
            ],
          },
        },
      ],
      () => [
        {
          type: 'end',
          stopReason: 'end_turn',
          message: { role: 'assistant', parts: [{ type: 'text', text: 'Proposed.' }] },
        },
      ],
    ];
    const events = await chat('change it');
    const proposal = events.find((e) => e.type === 'proposal');
    expect(proposal).toMatchObject({ edit: { repository: 'api', path: 'package.json' } });
    expect(readFileSync(file, 'utf8')).toBe(before);

    const edit = { repository: 'api', path: 'package.json', oldText, newText: `${oldText} ` };
    expect((await call('POST', `/w/${wsId}/assistant/apply`, edit)).status).toBe(200);
    expect(readFileSync(file, 'utf8')).not.toBe(before);
    // The same edit again no longer matches exactly once.
    expect(
      (await call('POST', `/w/${wsId}/assistant/apply`, { ...edit, oldText: 'nope' })).status,
    ).toBe(409);

    await call('PUT', '/assistant', { provider: 'ollama', models: {}, allowEdits: [] });
    expect((await call('POST', `/w/${wsId}/assistant/apply`, edit)).status).toBe(403);
    expect(
      (await call('POST', `/w/${wsId}/assistant/apply`, { ...edit, path: '.env' })).status,
    ).toBe(403);
  });

  it('runs AI link checks only where allowed, and keeps their settings on other saves', async () => {
    const status = (await (await call('GET', `/w/${wsId}/ai-check`)).json()) as LinkCheckStatus;
    expect(status).toMatchObject({ allowed: false, eligible: 0, usedThisMonth: 0 });
    expect(status.limits).toEqual({
      maxCallsPerRun: 25,
      maxTokensPerRun: 50_000,
      monthlyTokens: 500_000,
    });
    expect((await call('POST', `/w/${wsId}/ai-check`)).status).toBe(403);

    const linkCheck = {
      provider: 'anthropic',
      model: '',
      allow: [wsId],
      maxCallsPerRun: 5,
      maxTokensPerRun: 9000,
      monthlyTokens: 20000,
    };
    await call('PUT', '/assistant', { provider: 'ollama', models: {}, allowEdits: [], linkCheck });
    // A save without linkCheck (an older page) keeps it.
    const kept = (await (
      await call('PUT', '/assistant', { provider: 'ollama', models: {}, allowEdits: [] })
    ).json()) as AssistantInfo;
    expect(kept.settings.linkCheck).toEqual(linkCheck);

    const res = await call('POST', `/w/${wsId}/ai-check`);
    const events = (await res.text())
      .split('\n\n')
      .filter((c) => c.startsWith('data: '))
      .map((c) => JSON.parse(c.slice(6)) as LinkCheckEvent);
    expect(events).toEqual([
      { type: 'plan', eligible: 0, willCheck: 0, estimatedTokens: 0 },
      { type: 'done', checked: 0, suggested: 0, none: 0, tokens: 0, skipped: 0 },
    ]);
    await call('PUT', '/assistant', {
      provider: 'ollama',
      models: {},
      allowEdits: [],
      linkCheck: { ...linkCheck, allow: [] },
    });
  });

  it('starts the Claude Console sign-in, and says when ant is missing', async () => {
    const ok = await call('POST', '/assistant/console-login');
    expect(ok.status).toBe(200);
    expect(launched).toEqual([['ant', 'auth', 'login']]);
    antInstalled = false;
    const missing = await call('POST', '/assistant/console-login');
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { error: string }).error).toBe('ant_missing');
    antInstalled = true;
  });

  it('streams a change written by another process, such as linkmap mcp', async () => {
    const abort = new AbortController();
    const res = await fetch(`${url}/api/v1/w/${wsId}/changes`, {
      headers: { authorization: `Bearer ${TOKEN}` },
      signal: abort.signal,
    });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let text = '';
    const until = async (needle: string) => {
      while (!text.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) break;
        text += decoder.decode(value);
      }
    };
    await until('"ready"');
    const entry = hub.registry.get(wsId);
    if (!entry) throw new Error('workspace missing');
    const other = new SqliteGraphRepository(databasePath(entry.path));
    other.addAiUsage({ month: '2026-12', inputTokens: 1, outputTokens: 1, calls: 1 });
    other.close();
    await until('"changed"');
    expect(text).toContain('{"type":"changed","external":true}');
    abort.abort();
  });

  it('connects LinkMap to Claude Code and reports it', async () => {
    expect(await (await call('GET', '/assistant/claude-code')).json()).toEqual({
      installed: true,
      connected: false,
      canConnect: true,
    });
    const res = await call('POST', '/assistant/claude-code');
    expect(((await res.json()) as { connected: boolean }).connected).toBe(true);
    expect(claudeCalls).toContainEqual([
      'mcp',
      'add',
      '--scope',
      'user',
      '--transport',
      'http',
      'linkmap',
      `${url}/api/v1/mcp`,
      '--header',
      `Authorization: Bearer ${MCP_KEY}`,
    ]);
  });

  it('explains a provider that is not set up', async () => {
    ready = false;
    const events = await chat('hi');
    ready = true;
    expect(events).toEqual([{ type: 'error', message: 'No key Set ANTHROPIC_API_KEY.' }]);
  });
});
