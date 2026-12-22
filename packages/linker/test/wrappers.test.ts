import type { GraphNode, HttpCallReference } from '@linkmap/domain';
import { describe, expect, it } from 'vitest';
import { computeLinks, matchHttpCall } from '../src/index.js';

const node = (id: string, path: string, name: string, props: Record<string, unknown> = {}) =>
  ({
    id,
    projectId: 'web',
    kind: 'function',
    name,
    qualifiedName: `${path}#${name}`,
    location: { projectId: 'web', path, startLine: 1, endLine: 1 },
    props,
  }) as GraphNode;
const file = (path: string) => ({ ...node(`f:${path}`, path, path), kind: 'file' }) as GraphNode;
const endpoint = {
  id: 'ep',
  projectId: 'api',
  kind: 'endpoint',
  name: 'DELETE /api/v1/account/data',
  qualifiedName: 'x',
  location: { projectId: 'api', path: 'app/r.py', startLine: 1, endLine: 1 },
  props: { method: 'DELETE', localPath: '/api/v1/account/data', framework: 'other' },
} as GraphNode;

const viaCall = (id: string, name: string): HttpCallReference => ({
  type: 'http',
  id,
  fromNodeId: 'caller',
  method: 'DELETE',
  url: '/api/v1/account/data',
  via: { name, importedFrom: './client' },
  location: { projectId: 'web', path: 'src/api/jobs.ts', startLine: 3, endLine: 3 },
  snippet: '',
  producer: 't',
});

describe('calls through HTTP wrappers', () => {
  const nodes = [
    file('src/api/client.ts'),
    file('src/api/jobs.ts'),
    node('wrap', 'src/api/client.ts', 'apiFetch', { httpWrapper: true }),
    node('plain', 'src/api/client.ts', 'formatPath'),
    node('caller', 'src/api/jobs.ts', 'deleteData'),
    endpoint,
  ];

  it('links a call through an imported wrapper and drops calls to other helpers', () => {
    const result = computeLinks({
      nodes,
      references: [viaCall('a', 'apiFetch'), viaCall('b', 'formatPath'), viaCall('c', 'missing')],
      decisions: new Map(),
    });
    expect(result.edges.map((e) => `${e.src}->${e.dst}:${e.confidence}`)).toEqual([
      'caller->ep:detected',
    ]);
    expect(result.unresolvedReferenceIds).toEqual([]);
  });
});

describe('matcher', () => {
  it('does not guess for fully dynamic URLs', () => {
    const ref = { ...viaCall('d', 'x'), url: '{}', method: 'GET' };
    expect(matchHttpCall(ref, [{ nodeId: 'ep', method: 'GET', path: '/usage' }])).toEqual([]);
  });
});
