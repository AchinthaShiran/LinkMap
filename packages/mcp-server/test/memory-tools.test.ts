import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import { SqliteNoteStore } from '@linkmap/memory';
import { DETECTORS, PLUGINS } from '@linkmap/workspaces';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLinkMapMcpServer, type WorkspaceSource } from '../src/index.js';

const SHOP = resolve(import.meta.dirname, '../../../fixtures/shop');

describe('memory tools', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkmap-notes-'));
  const repo = new SqliteGraphRepository(':memory:');
  const notes = new SqliteNoteStore(':memory:', { kind: 'workspace', id: 'w1' });
  const info = { id: 'w1', name: 'shop', path: root, missing: false };
  let writable = true;
  const source: WorkspaceSource = {
    list: () => [info],
    open: () => ({ info, repo }),
    allowEdits: () => false,
    notes: () => notes,
    memoryWritable: () => writable,
  };

  beforeAll(async () => {
    cpSync(SHOP, join(root, 'shop'), { recursive: true });
    repo.createWorkspace('shop');
    const indexer = new Indexer({ repository: repo, plugins: PLUGINS, detectors: DETECTORS });
    await indexer.addProject(join(root, 'shop/web'), 'web');
    await indexer.addProject(join(root, 'shop/api'), 'api');
    await indexer.indexAll();
    linkWorkspace(repo);
  });

  const connect = async (withNotes = true) => {
    const server = createLinkMapMcpServer({
      source: withNotes ? source : { ...source, notes: undefined },
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'claude-code', version: '1' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as { text: string }[]).map((c) => c.text).join('');
      return { text, isError: result.isError === true };
    };
    return { client, call };
  };

  it('offers note tools only when the workspace has notes', async () => {
    const names = async (withNotes: boolean) =>
      (await (await connect(withNotes)).client.listTools()).tools.map((t) => t.name);
    expect(await names(true)).toEqual(
      expect.arrayContaining([
        'memory_brief',
        'remember',
        'recall',
        'context_for',
        'update_memory',
        'forget',
      ]),
    );
    expect(await names(false)).not.toContain('recall');
  });

  it('remembers, recalls by words and by code, updates and forgets', async () => {
    const { call } = await connect();
    const saved = await call('remember', {
      kind: 'gotcha',
      title: 'Product ids are slugs, not numbers',
      body: 'GET /api/products/:id takes the slug, e.g. "blue-mug".',
      tags: ['products'],
      about: ['/api/products/:id'],
    });
    expect(saved.isError).toBe(false);
    const id = saved.text.match(/Remembered (\S+):/)?.[1] ?? '';
    expect(notes.get(id)?.author).toBe('claude-code');
    expect(notes.get(id)?.anchors).toHaveLength(1);

    const byWords = await call('recall', { query: 'slug' });
    expect(byWords.text).toContain('Product ids are slugs');

    const byCode = await call('recall', { query: '', about: ['/api/products/:id'] });
    expect(byCode.text).toContain('linked code');

    const brief = await call('memory_brief');
    expect(brief.text).toContain('# Memory for "shop"');
    expect(brief.text).toContain('[gotcha] Product ids are slugs');

    const { client } = await connect();
    const resources = await client.listResources();
    expect(resources.resources.map((r) => r.uri)).toEqual(['linkmap://memory/shop']);
    const read = await client.readResource({ uri: 'linkmap://memory/shop' });
    expect((read.contents[0] as { text: string }).text).toContain('Product ids are slugs');
    const prompt = await client.getPrompt({ name: 'load_memory', arguments: {} });
    expect(JSON.stringify(prompt.messages)).toContain('Product ids are slugs');

    const context = await call('context_for', { node: '/api/products/:id' });
    expect(context.text).toContain('Product ids are slugs');

    await call('update_memory', { id, title: 'Product ids are slugs' });
    expect(notes.get(id)?.title).toBe('Product ids are slugs');

    await call('forget', { id });
    expect((await call('recall', { query: 'slug' })).text).toContain('Nothing in memory matches');
  });

  it('refuses writes when notes are read-only for agents', async () => {
    writable = false;
    const { call } = await connect();
    const result = await call('remember', { kind: 'fact', title: 'x', body: '' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('read-only');
    writable = true;
  });
});
