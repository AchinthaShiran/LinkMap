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

describe('Retrofit base path', () => {
  const node = (id: string, projectId: string, kind: GraphNode['kind'], props = {}): GraphNode => ({
    id,
    projectId,
    kind,
    name: id,
    qualifiedName: id,
    location: {
      projectId,
      path: kind === 'file' ? 'Net.kt' : 'routes.py',
      startLine: 1,
      endLine: 1,
    },
    props,
  });
  const nodes = [
    node('net', 'app', 'file', { retrofitBasePaths: ['/api/v1/'] }),
    node('orders', 'api', 'endpoint', { method: 'GET', localPath: '/api/v1/orders' }),
  ];
  const ref = (baseHint?: string): HttpCallReference => ({
    ...call('r', '/orders'),
    method: 'GET',
    location: { projectId: 'app', path: 'Api.kt', startLine: 1, endLine: 1 },
    ...(baseHint ? { baseHint } : {}),
  });

  it('prefixes relative Retrofit paths with the base URL path', () => {
    const result = computeLinks({
      nodes,
      references: [ref('Retrofit baseUrl')],
      decisions: new Map(),
    });
    expect(result.edges.map((e) => [e.dst, e.confidence])).toEqual([['orders', 'detected']]);
  });

  it('leaves host-relative paths ("/orders") alone: at most a guess to check', () => {
    const result = computeLinks({ nodes, references: [ref()], decisions: new Map() });
    expect(result.edges.every((e) => e.confidence === 'inferred')).toBe(true);
  });
});
