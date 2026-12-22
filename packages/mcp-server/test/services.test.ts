import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { createLinkMapMcpServer, type WorkspaceSource } from '../src/index.js';

describe('outside_services', () => {
  const repo = new SqliteGraphRepository(':memory:');
  repo.createWorkspace('front');
  const info = { id: 'w1', name: 'front', path: '/tmp/front', missing: false };
  const base: WorkspaceSource = {
    list: () => [info],
    open: () => ({ info, repo }),
    allowEdits: () => false,
  };

  const connect = async (source: WorkspaceSource) => {
    const server = createLinkMapMcpServer({ source });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1' });
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
  };

  it('tells every client when to use LinkMap', async () => {
    const text = (await connect(base)).getInstructions() ?? '';
    expect(text).toContain('### When to use it');
    expect(text).toContain('call impact on it');
    expect(text).toContain('memory_brief');
  });

  it('is offered only when the source can list services', async () => {
    const { tools } = await (await connect(base)).listTools();
    expect(tools.map((t) => t.name)).not.toContain('outside_services');
  });

  it('lists data stores and unknown APIs with suggestions', async () => {
    const client = await connect({
      ...base,
      services: async () => [
        {
          name: 'PostgreSQL',
          category: 'database',
          hosts: ['db.local:5432'],
          uses: [{ path: '.env', line: 1, how: 'config', detail: 'postgres://db.local:5432/app' }],
        },
        {
          name: 'API on localhost:9100',
          category: 'unknown-api',
          hosts: [],
          uses: [{ path: 'src/a.js', line: 3, how: 'http', detail: 'GET http://localhost:9100/x' }],
          suggestions: [
            { name: 'billing', path: '/code/billing', reasons: ['it listens on port 9100'] },
          ],
        },
      ],
    });
    const result = await client.callTool({ name: 'outside_services', arguments: {} });
    const text = (result.content as { text: string }[])[0]?.text ?? '';
    expect(text).toContain('## PostgreSQL (database) db.local:5432');
    expect(text).toContain('- config postgres://db.local:5432/app at .env:1');
    expect(text).toContain('possibly served by billing (/code/billing): it listens on port 9100');
  });
});
