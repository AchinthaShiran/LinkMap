import type { GraphNode, HttpCallReference } from '@linkmap/domain';
import { describe, expect, it } from 'vitest';
import { computeLinks, suggestEndpoints } from '../src/index.js';

const call = (id: string, url: string): HttpCallReference => ({
  type: 'http',
  id,
  fromNodeId: 'fn',
  method: 'POST',
  url,
  location: { projectId: 'web', path: 'src/a.js', startLine: 1, endLine: 1 },
  snippet: '',
  producer: 't',
});

describe('ignored hosts', () => {
  it('drops calls to an ignored host, case-insensitively, and nothing else', () => {
    const result = computeLinks({
      nodes: [] as GraphNode[],
      references: [call('a', 'https://Analytics.Example.com/v1/events'), call('b', '/api/x')],
      decisions: new Map(),
      ignoredHosts: new Set(['analytics.example.com']),
    });
    expect(result.unresolvedReferenceIds).toEqual(['b']);
  });
});

describe('suggestEndpoints', () => {
  const endpoints = [
    { nodeId: 'msg', method: 'POST', path: '/api/v1/chat/{session_id}/messages' },
    { nodeId: 'starter', method: 'GET', path: '/api/v1/chat/starter-queries' },
    { nodeId: 'orders', method: 'POST', path: '/api/orders' },
  ];

  it('ranks endpoints that share path words', () => {
    const s = suggestEndpoints({ method: 'POST', url: '/api/v1/chat/message' }, endpoints);
    expect(s.map((x) => x.nodeId)).toEqual(['msg', 'starter', 'orders']);
    expect(s[0]?.score).toBeGreaterThan(s[1]?.score ?? 1);
  });

  it('returns nothing when no words are shared', () => {
    expect(suggestEndpoints({ url: '/zzz' }, endpoints)).toEqual([]);
  });
});
