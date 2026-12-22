import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FileFacts, GraphNode } from '@linkmap/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteGraphRepository } from '../src/index.js';

const node = (id: string, name: string, path = 'src/a.ts'): GraphNode => ({
  id,
  projectId: 'p1',
  kind: 'function',
  name,
  qualifiedName: `${path}#${name}`,
  location: { projectId: 'p1', path, startLine: 1, endLine: 3 },
  props: {},
});

const facts = (path: string, nodes: GraphNode[]): FileFacts => ({
  projectId: 'p1',
  path,
  contentHash: `hash-${path}-${nodes.length}`,
  nodes,
  localEdges: nodes.length > 1 ? [{ src: nodes[0]!.id, dst: nodes[1]!.id, kind: 'calls' }] : [],
  references: [],
});

describe('SqliteGraphRepository', () => {
  let repo: SqliteGraphRepository;

  beforeEach(() => {
    repo = new SqliteGraphRepository(':memory:');
    const ws = repo.createWorkspace('test');
    repo.upsertProject({
      id: 'p1',
      workspaceId: ws.id,
      name: 'web',
      rootPath: '/tmp/web',
      types: [],
    });
  });
  afterEach(() => repo.close());

  it('stores and replaces facts per file', () => {
    repo.replaceFileFacts(facts('src/a.ts', [node('n1', 'createOrder'), node('n2', 'saveOrder')]));
    expect(repo.edgesOf('n1', 'out')).toHaveLength(1);

    repo.replaceFileFacts(facts('src/a.ts', [node('n3', 'cancelOrder')]));
    expect(repo.getNode('n1')).toBeUndefined();
    expect(repo.edgesOf('n1', 'out')).toHaveLength(0);
    expect(repo.fileHashes('p1').get('src/a.ts')).toBe('hash-src/a.ts-1');
  });

  it('searches identifiers by word parts', () => {
    repo.replaceFileFacts(
      facts('src/a.ts', [node('n1', 'createOrder'), node('n2', 'listCustomers')]),
    );
    expect(repo.searchNodes('order', 10).map((n) => n.id)).toEqual(['n1']);
    expect(repo.searchNodes('customer', 10).map((n) => n.id)).toEqual(['n2']);
  });

  it('keeps user decisions across link rebuilds', () => {
    repo.saveDecision({ referenceId: 'r1', targetNodeId: 'n1', decidedAt: 'now' });
    repo.replaceLinks({
      edges: [],
      evidence: [],
      candidates: [],
      unresolvedReferenceIds: [],
      derivedProps: [],
    });
    expect(repo.decisions().get('r1')?.targetNodeId).toBe('n1');
  });

  it('removes a project and all its rows', () => {
    repo.replaceFileFacts(facts('src/a.ts', [node('n1', 'createOrder')]));
    repo.removeProject('p1');
    expect(repo.stats()).toMatchObject({ projects: 0, nodes: 0, files: 0 });
    expect(repo.searchNodes('order', 10)).toHaveLength(0);
  });

  it('changes its mark when this or another connection writes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'linkmap-mark-'));
    const file = join(dir, 'graph.db');
    const a = new SqliteGraphRepository(file);
    const b = new SqliteGraphRepository(file);
    try {
      const start = a.changeMark();
      expect(a.changeMark()).toBe(start);
      b.addAiUsage({ month: '2026-12', inputTokens: 1, outputTokens: 1, calls: 1 });
      const afterOther = a.changeMark();
      expect(afterOther).not.toBe(start);
      a.addAiUsage({ month: '2026-12', inputTokens: 1, outputTokens: 1, calls: 1 });
      expect(a.changeMark()).not.toBe(afterOther);
    } finally {
      a.close();
      b.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
