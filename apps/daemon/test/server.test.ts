import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type {
  CrossLink,
  ExternalService,
  FolderInspection,
  FolderListing,
  GraphView,
  HookSessionResponse,
  MemoryResponse,
  NodeDetail,
  NoteDto,
  PendingAction,
  ReviewItem,
  WorkspaceResponse,
  WorkspaceSummary,
} from '@linkmap/api-contract';
import type { GraphNode } from '@linkmap/domain';
import { WorkspaceRegistry } from '@linkmap/workspaces';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowHostsFor, createServer, WorkspaceHub } from '../src/index.js';

const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/shop');
const TOKEN = 'test-token-0123456789';
const HOST = '127.0.0.1:4820';

describe('daemon', () => {
  let app: FastifyInstance;
  let shopId: string;
  const hub = new WorkspaceHub(new WorkspaceRegistry(mkdtempSync(join(tmpdir(), 'linkmap-hub-'))));

  const raw = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    headers = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { host: HOST, authorization: `Bearer ${TOKEN}`, ...headers },
      ...(body === undefined ? {} : { payload: body as object }),
    });
  /** Calls a route of the shop workspace; '/workspace' is the workspace itself. */
  const api = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    headers = {},
  ) => raw(method, `/w/${shopId}${url === '/workspace' ? '/' : url}`, body, headers);

  beforeAll(async () => {
    app = await createServer({
      hub,
      token: TOKEN,
      mcpKey: 'test-mcp-key-0123456789',
      allowedHosts: allowHostsFor(4820),
    });
    const created = await raw('POST', '/workspaces', { name: 'shop' });
    expect(created.statusCode).toBe(201);
    shopId = created.json<WorkspaceSummary>().id;
    for (const name of ['web', 'api']) {
      expect((await api('POST', '/projects', { path: join(FIXTURE, name) })).statusCode).toBe(201);
    }
    expect((await api('POST', '/scan')).json()).toMatchObject({ indexed: 12, errors: [] });
  });
  afterAll(() => app.close());

  it('lists outside services the code calls', async () => {
    const services = (await api('GET', '/external')).json<ExternalService[]>();
    expect(services).toEqual([
      expect.objectContaining({
        id: 'analytics.example.com',
        hosts: ['analytics.example.com'],
        ignored: false,
        uses: [expect.objectContaining({ how: 'http', path: 'src/components/ProductCard.jsx' })],
      }),
    ]);
  });

  it('ignores a whole external host and can undo it', async () => {
    const before = (await api('GET', '/review')).json<ReviewItem[]>();
    expect(before.map((i) => i.host)).toEqual(['analytics.example.com']);
    await api('POST', '/ignored-hosts', { host: 'analytics.example.com' });
    expect((await api('GET', '/review')).json()).toEqual([]);
    expect((await api('GET', '/workspace')).json<WorkspaceResponse>().ignoredHosts).toEqual([
      'analytics.example.com',
    ]);
    await api('POST', '/ignored-hosts', { host: 'analytics.example.com', ignored: false });
    expect((await api('GET', '/review')).json()).toHaveLength(1);
  });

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
    expect(view.nodes.map((n) => n.kind)).toEqual(['project', 'project', 'external_service']);
    // The web app's analytics call shows as a line to an outside service.
    expect(view.edges).toMatchObject([
      { kind: 'http_calls', count: 6 },
      { kind: 'http_calls', dst: 'service:analytics.example.com', count: 1 },
    ]);

    const [line] = view.edges;
    const links = (await api('GET', `/links?from=${line!.src}&to=${line!.dst}`)).json<
      CrossLink[]
    >();
    expect(links).toHaveLength(6);
    expect(links.every((l) => l.from.projectId === line!.src && l.to.kind === 'endpoint')).toBe(
      true,
    );
    expect((await api('GET', `/links?from=${line!.dst}&to=${line!.src}`)).json()).toEqual([]);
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

  describe('workspaces', () => {
    it('lists workspaces with what needs checking', async () => {
      const list = (await raw('GET', '/workspaces')).json<WorkspaceSummary[]>();
      expect(list).toMatchObject([{ id: shopId, name: 'shop', managed: true, missing: false }]);
      expect(list[0]?.stats?.lastIndexedAt).toBeTruthy();
    });

    it('keeps workspaces apart', async () => {
      const other = (await raw('POST', '/workspaces', { name: 'other' })).json<WorkspaceSummary>();
      const search = await raw('GET', `/w/${other.id}/search?q=orders`);
      expect(search.json()).toEqual([]);
      expect((await raw('GET', `/w/${other.id}/graph`)).json<GraphView>().nodes).toEqual([]);
      expect((await raw('DELETE', `/workspaces/${other.id}`)).statusCode).toBe(204);
      expect((await raw('GET', `/w/${other.id}/`)).statusCode).toBe(404);
    });

    it('rejects blank names and unknown ids', async () => {
      expect((await raw('POST', '/workspaces', { name: '  ' })).statusCode).toBe(400);
      expect((await raw('DELETE', '/workspaces/nope')).statusCode).toBe(404);
    });
  });

  describe('folders', () => {
    it('lists sub-folders and marks git repositories', async () => {
      const listing = (
        await raw('GET', `/folders?path=${encodeURIComponent(FIXTURE)}`)
      ).json<FolderListing>();
      expect(listing.folders.map((f) => f.name)).toEqual(['api', 'web']);
      expect(listing.parent).toBeTruthy();
      const top = (await raw('GET', '/folders')).json<FolderListing>();
      expect(top.path).toBeNull();
      expect(top.folders.length).toBeGreaterThan(0);
    });

    it('previews what a folder would be detected as', async () => {
      const info = (
        await raw('GET', `/folders/inspect?path=${encodeURIComponent(join(FIXTURE, 'api'))}`)
      ).json<FolderInspection>();
      expect(info).toMatchObject({ name: 'api', types: ['express-service', 'node'] });
    });

    it('requires the token', async () => {
      expect((await raw('GET', '/folders', undefined, { authorization: '' })).statusCode).toBe(401);
    });
  });

  // Last: it settles the shop's only open call.
  it('runs or drops agent actions waiting for approval', async () => {
    const { repo } = hub.get(shopId);
    const call = repo.allReferences().find((r) => r.type === 'http');
    expect(call).toBeDefined();
    const base = { requestedBy: 'claude-code', createdAt: new Date().toISOString() };
    repo.addPendingAction({
      ...base,
      id: 'edit-1',
      kind: 'edit_file',
      summary: 'edit api/src/server.js',
      payload: { repository: 'api', path: 'src/server.js', oldText: 'a', newText: 'b' },
    });
    repo.addPendingAction({
      ...base,
      id: 'decide-1',
      kind: 'decide_link',
      summary: 'reject every match',
      payload: { reference: call?.id, endpoint: 'reject' },
    });
    expect((await api('GET', '/approvals')).json<PendingAction[]>().map((a) => a.id)).toEqual([
      'edit-1',
      'decide-1',
    ]);

    // Declining leaves the files alone.
    expect((await api('POST', '/approvals/edit-1', { approve: false })).json()).toEqual({
      message: 'Declined: edit api/src/server.js.',
    });
    expect((await api('POST', '/approvals/decide-1', { approve: true })).statusCode).toBe(200);
    expect(repo.decisions().get(call?.id ?? '')?.targetNodeId).toBeNull();
    expect((await api('GET', '/approvals')).json()).toEqual([]);
    expect((await api('POST', '/approvals/decide-1', { approve: true })).statusCode).toBe(404);
  });

  it('keeps notes per workspace: write, search, forget, restore, and agent write switch', async () => {
    const created = await api('POST', '/memory', {
      kind: 'convention',
      title: 'Prices are integer cents',
      body: 'Never floats. token=abcdef123456 should not survive.',
      tags: ['money'],
    });
    expect(created.statusCode).toBe(201);
    const note = created.json<NoteDto>();
    expect(note).toMatchObject({ author: 'you', archived: false });
    expect(note.body).not.toContain('abcdef123456');

    const found = (await api('GET', '/memory?q=cents')).json<MemoryResponse>();
    expect(found.notes.map((n) => n.id)).toEqual([note.id]);
    expect(found.notes[0]?.why).toContain('words');
    expect(found.agentsMayWrite).toBe(true);

    expect((await api('PUT', `/memory/${note.id}`, { archived: true })).statusCode).toBe(200);
    expect((await api('GET', '/memory')).json<MemoryResponse>().notes).toEqual([]);
    const archived = (await api('GET', '/memory?archived=1')).json<MemoryResponse>();
    expect(archived.notes.map((n) => n.id)).toEqual([note.id]);
    await api('PUT', `/memory/${note.id}`, { archived: false });

    expect((await api('PUT', '/memory/nope', { pinned: true })).statusCode).toBe(404);
    expect((await api('POST', '/memory', { kind: 'nope', title: 'x' })).statusCode).toBe(400);

    // The plugin's hooks find the workspace from the agent's folder, with the MCP key only.
    const hook = (cwd: string, key = 'test-mcp-key-0123456789') =>
      app.inject({
        method: 'GET',
        url: `/api/v1/hooks/session?cwd=${encodeURIComponent(cwd)}`,
        headers: { host: HOST, authorization: `Bearer ${key}` },
      });
    const inside = (await hook(join(FIXTURE, 'api', 'src'))).json<HookSessionResponse>();
    expect(inside).toMatchObject({ workspace: { id: shopId, name: 'shop' }, remind: true });
    expect(inside.brief).toContain('Prices are integer cents');
    expect((await hook(tmpdir())).json<HookSessionResponse>().workspace).toBeNull();
    expect((await hook(FIXTURE, 'wrong-key')).statusCode).toBe(401);

    await api('PUT', '/memory-settings', { remindAgents: false });
    expect((await hook(join(FIXTURE, 'api'))).json<HookSessionResponse>().remind).toBe(false);
    await api('PUT', '/memory-settings', { remindAgents: true });

    await api('PUT', '/memory-settings', { agentsMayWrite: false });
    expect((await api('GET', '/memory')).json<MemoryResponse>().agentsMayWrite).toBe(false);
    await api('PUT', '/memory-settings', { agentsMayWrite: true });
  });

  it('keeps permissions per workspace', async () => {
    expect((await api('GET', '/permissions')).json()).toEqual({
      changeFiles: false,
      aiChecks: false,
      agentsMayWrite: true,
      remindAgents: true,
      docComments: true,
    });
    expect((await api('PUT', '/permissions', { docComments: false })).json()).toMatchObject({
      docComments: false,
    });
    await api('PUT', '/permissions', { docComments: true });
    const changed = await api('PUT', '/permissions', { changeFiles: true, agentsMayWrite: false });
    expect(changed.json()).toMatchObject({ changeFiles: true, agentsMayWrite: false });
    // The same lists the memory page and the agents read.
    expect((await api('GET', '/memory')).json<MemoryResponse>().agentsMayWrite).toBe(false);
    expect((await api('PUT', '/permissions', { aiChecks: 'yes' })).statusCode).toBe(400);
    await api('PUT', '/permissions', { changeFiles: false, agentsMayWrite: true });
  });
});
