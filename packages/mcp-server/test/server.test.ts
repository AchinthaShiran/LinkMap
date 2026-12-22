import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import { DETECTORS, PLUGINS } from '@linkmap/workspaces';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLinkMapMcpServer, type EditMode, type WorkspaceSource } from '../src/index.js';

const SHOP = resolve(import.meta.dirname, '../../../fixtures/shop');

describe('LinkMap MCP server', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkmap-mcp-'));
  const repo = new SqliteGraphRepository(':memory:');
  let allowEdits = false;
  const info = { id: 'w1', name: 'shop', path: root, missing: false };
  const source: WorkspaceSource = {
    list: () => [info],
    open: () => ({ info, repo }),
    allowEdits: () => allowEdits,
  };

  beforeAll(async () => {
    cpSync(SHOP, join(root, 'shop'), { recursive: true });
    writeFileSync(join(root, 'shop/api/.env'), 'SECRET=1');
    repo.createWorkspace('shop');
    const indexer = new Indexer({ repository: repo, plugins: PLUGINS, detectors: DETECTORS });
    await indexer.addProject(join(root, 'shop/web'), 'web');
    await indexer.addProject(join(root, 'shop/api'), 'api');
    await indexer.indexAll();
    linkWorkspace(repo);
  });

  /**
   * `answer` makes the test client support MCP elicitation and reply to every approval
   * question with it; without one the client can't be asked, as in older MCP clients.
   */
  const connect = async (
    editMode: EditMode = 'direct',
    answer?: 'accept' | 'decline' | 'cancel',
  ) => {
    const server = createLinkMapMcpServer({ source, editMode });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client(
      { name: 'test', version: '1' },
      answer ? { capabilities: { elicitation: {} } } : {},
    );
    const asked: string[] = [];
    if (answer) {
      client.setRequestHandler(ElicitRequestSchema, async (request) => {
        asked.push(request.params.message);
        return { action: answer, ...(answer === 'accept' ? { content: {} } : {}) };
      });
    }
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as { text: string }[]).map((c) => c.text).join('');
      return { text, isError: result.isError === true };
    };
    return { client, call, asked };
  };

  it('lists its tools', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_file',
      'decide_link',
      'edit_file',
      'find_in_files',
      'get_node',
      'impact',
      'links_between',
      'list_repositories',
      'list_workspaces',
      'read_file',
      'search',
      'suggest_link',
      'trace',
      'uncertain_links',
      'unresolved_calls',
    ]);
  });

  it('answers map questions', async () => {
    const { call } = await connect();
    expect((await call('search', { query: 'orders' })).text).toContain(
      'endpoint POST /api/orders [api]',
    );
    const node = await call('get_node', { node: 'POST /api/orders' });
    expect(node.text).toContain('Used by:');
    expect(node.text).toMatch(/http_calls function createOrder \[web\]/);
    expect(
      (await call('links_between', { from_repository: 'web', to_repository: 'api' })).text,
    ).toMatch(/^6 links from web to api/m);
    expect((await call('unresolved_calls')).text).toContain('analytics.example.com');
    expect((await call('impact', { node: 'POST /api/orders' })).text).toMatch(
      /things depend on POST \/api\/orders/,
    );
  });

  it('reads files inside repositories only', async () => {
    const { call } = await connect();
    const file = await call('read_file', { repository: 'api', path: 'src/server.js', end_line: 3 });
    expect(file.text).toMatch(/^api\/src\/server\.js \(lines 1-3 of \d+\)/);
    expect(
      (await call('read_file', { repository: 'api', path: '../web/package.json' })).isError,
    ).toBe(true);
    expect((await call('read_file', { repository: 'api', path: '.env' })).text).toContain(
      'may hold secrets',
    );
    expect(
      (await call('find_in_files', { repository: 'api', text: 'router.post' })).text,
    ).toContain('src/routes/orders.js');
  });

  it('edits only when allowed, and proposes without writing in propose mode', async () => {
    const target = join(root, 'shop/api/src/server.js');
    const before = readFileSync(target, 'utf8');
    const edit = {
      repository: 'api',
      path: 'src/server.js',
      old_text: "'/health'",
      new_text: "'/healthz'",
    };

    allowEdits = false;
    const direct = await connect('direct', 'accept');
    expect((await direct.call('edit_file', edit)).text).toContain('turned off');

    allowEdits = true;
    const proposing = await connect('propose');
    expect((await proposing.call('edit_file', edit)).text).toContain(
      'Proposed a change to api/src/server.js',
    );
    expect(readFileSync(target, 'utf8')).toBe(before);

    expect((await direct.call('edit_file', edit)).text).toBe('Edited api/src/server.js.');
    // The person was asked first, and saw the change.
    expect(direct.asked.at(-1)).toContain("Replace:\n'/health'");
    expect(readFileSync(target, 'utf8')).toContain("'/healthz'");
    expect((await direct.call('edit_file', edit)).isError).toBe(true); // old text is gone now
    expect(
      (await direct.call('create_file', { repository: 'api', path: '.env.local', content: 'x' }))
        .isError,
    ).toBe(true);
  });

  it('asks before changing anything, and waits in LinkMap when it cannot ask', async () => {
    allowEdits = true;
    const target = join(root, 'shop/api/src/server.js');
    const before = readFileSync(target, 'utf8');
    const edit = {
      repository: 'api',
      path: 'src/server.js',
      old_text: 'app.listen(',
      new_text: 'x(',
    };

    const declining = await connect('direct', 'decline');
    expect((await declining.call('edit_file', edit)).text).toContain('The user declined');

    const dismissed = await connect('direct', 'cancel');
    expect((await dismissed.call('edit_file', edit)).text).toContain(
      'Waiting for approval in LinkMap',
    );
    const silent = await connect('direct'); // a client that can't be asked
    const waiting = await silent.call('edit_file', edit);
    expect(waiting.text).toContain('Waiting for approval in LinkMap: edit api/src/server.js');
    expect(waiting.text).toContain('linkmap serve'); // no LinkMap server is running in tests
    expect(readFileSync(target, 'utf8')).toBe(before);

    const pending = repo.pendingActions();
    expect(pending).toHaveLength(2);
    expect(pending[0]).toMatchObject({ kind: 'edit_file', requestedBy: 'test' });
    for (const a of pending) repo.takePendingAction(a.id);
    allowEdits = false;
  });

  it('draws routes and neighbourhoods as text', async () => {
    const { call } = await connect();
    const route = await call('trace', { from: 'ProductCard', to: 'getProduct' });
    expect(route.text).toContain('┌ [web] ProductCard');
    expect(route.text).toContain('▼');
    const node = await call('get_node', { node: 'ProductCard' });
    expect(node.text).toContain('● [web] ProductCard');
  });

  it('reviews uncertain links only where the user allowed it', async () => {
    const { call } = await connect('direct', 'accept');
    // The shop fixture leaves only an external call open, which is never sent for checking.
    const listed = (await call('uncertain_links')).text;
    expect(listed).toContain('No calls need a pick from you right now.');
    // The one open call goes to an outside service, so the tool says so instead of nothing.
    expect(listed).toContain('1 call outside services (analytics.example.com)');
    const external = repo.unresolvedReferences()[0];
    expect(external).toBeDefined();
    const suggest = await call('suggest_link', {
      reference: external?.id,
      endpoint: 'none',
      confidence: 'low',
      reason: 'x',
    });
    expect(suggest).toMatchObject({ isError: true });
    expect(suggest.text).toContain('turned off');

    const decide = { reference: external?.id, endpoint: 'reject' };
    allowEdits = false;
    expect((await call('decide_link', decide)).text).toContain('turned off');
    allowEdits = true;
    expect((await call('decide_link', decide)).text).toBe('Rejected every match for this call.');
    expect(repo.decisions().get(external?.id ?? '')?.targetNodeId).toBeNull();
    expect((await call('decide_link', { ...decide, endpoint: 'not-an-endpoint' })).isError).toBe(
      true,
    );
    allowEdits = false;
  });
});
