import type { FileFacts, GraphNode } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { beforeEach, describe, expect, it } from 'vitest';
import { findPath, traverse } from '../src/index.js';

const n = (id: string): GraphNode => ({
  id,
  projectId: 'p',
  kind: 'function',
  name: id,
  qualifiedName: id,
  props: {},
});

// a -> b -> c -> d, a -> x, b ~> e (inferred link)
function seed(repo: SqliteGraphRepository) {
  repo.createWorkspace('w');
  const facts: FileFacts = {
    projectId: 'p',
    path: 'f.ts',
    contentHash: 'h',
    nodes: ['a', 'b', 'c', 'd', 'x', 'e'].map(n),
    localEdges: [
      { src: 'a', dst: 'b', kind: 'calls' },
      { src: 'b', dst: 'c', kind: 'calls' },
      { src: 'c', dst: 'd', kind: 'calls' },
      { src: 'a', dst: 'x', kind: 'renders' },
      { src: 'd', dst: 'a', kind: 'contains' },
    ],
    references: [],
  };
  repo.replaceFileFacts(facts);
  repo.replaceLinks({
    edges: [
      { id: 'be', src: 'b', dst: 'e', kind: 'http_calls', confidence: 'inferred', props: {} },
    ],
    evidence: [],
    candidates: [],
    unresolvedReferenceIds: [],
    derivedProps: [],
  });
}

describe('traversal', () => {
  let repo: SqliteGraphRepository;
  beforeEach(() => {
    repo = new SqliteGraphRepository(':memory:');
    seed(repo);
  });

  it('walks downstream with depth and weakest confidence', () => {
    const reached = traverse(repo, 'a', 'out').map((r) => [r.node.id, r.depth, r.confidence]);
    expect(reached).toEqual([
      ['b', 1, 'detected'],
      ['x', 1, 'detected'],
      ['c', 2, 'detected'],
      ['e', 2, 'inferred'],
      ['d', 3, 'detected'],
    ]);
  });

  it('walks upstream and ignores structural edges', () => {
    expect(traverse(repo, 'd', 'in').map((r) => r.node.id)).toEqual(['c', 'b', 'a']);
  });

  it('respects maxDepth', () => {
    expect(traverse(repo, 'a', 'out', { maxDepth: 1 }).map((r) => r.node.id)).toEqual(['b', 'x']);
  });

  it('finds the shortest path', () => {
    expect(findPath(repo, 'a', 'd')?.map((s) => s.node.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(findPath(repo, 'd', 'a')).toBeUndefined();
  });
});
