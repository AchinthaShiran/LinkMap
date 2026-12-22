import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import { DETECTORS, PLUGINS } from '@linkmap/workspaces';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLinkMapMcpServer, type WorkspaceSource } from '../src/index.js';

describe('review_links prompt', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkmap-prompt-'));
  const repo = new SqliteGraphRepository(':memory:');
  let allowAi = true;
  const source: WorkspaceSource = {
    list: () => [{ id: 'ws1', name: 'Users', path: root, missing: false }],
    open: () => ({ info: { id: 'ws1', name: 'Users', path: root, missing: false }, repo }),
    allowEdits: () => false,
    allowAiCheck: () => allowAi,
  };

  beforeAll(async () => {
    const files: Record<string, string> = {
      'api/package.json': '{"dependencies":{"express":"^5.0.0"}}',
      'api/src/server.js': [
        "const express = require('express');",
        'const app = express();',
        "app.get('/api/v1/users/:id', (req, res) => res.json({}));",
        "app.get('/api/v2/users/:id', (req, res) => res.json({}));",
      ].join('\n'),
      'web/package.json': '{"dependencies":{"react":"^19.0.0"}}',
      'web/src/User.jsx': 'export const load = (id) => fetch(`/users/${id}`);\n',
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    repo.createWorkspace('prompt');
    const indexer = new Indexer({ repository: repo, plugins: PLUGINS, detectors: DETECTORS });
    await indexer.addProject(join(root, 'web'), 'web');
    await indexer.addProject(join(root, 'api'), 'api');
    await indexer.indexAll();
    linkWorkspace(repo);
  });

  const brief = async (args: Record<string, string> = {}) => {
    const server = createLinkMapMcpServer({ source });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const listed = await client.listPrompts();
    expect(listed.prompts.map((p) => p.name)).toContain('review_links');
    const result = await client.getPrompt({ name: 'review_links', arguments: args });
    const first = result.messages[0];
    if (!first) throw new Error('no message');
    return (first.content as { text: string }).text;
  };

  it('hands the agent the pending calls and the steps to settle them', async () => {
    const text = await brief();
    expect(text).toContain('workspace "Users" (1 waiting)');
    expect(text).toContain('suggest_link');
    expect(text).toContain('/users/${id}');
    expect(text).toContain('/api/v1/users/:id');
    expect(text).toContain('Leave confirming to the user');
  });

  it('says when AI checks are off, and when the workspace is unknown', async () => {
    allowAi = false;
    expect(await brief()).toContain('AI checks are turned off for "Users"');
    allowAi = true;
    expect(await brief({ workspace: 'nope' })).toContain('No workspace "nope"');
  });
});
