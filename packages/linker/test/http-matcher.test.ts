import type { HttpCallReference } from '@linkmap/domain';
import { describe, expect, it } from 'vitest';
import { matchHttpCall, normalizePath } from '../src/index.js';

const ref = (url: string, method?: string, baseHint?: string): HttpCallReference => ({
  type: 'http',
  id: 'r',
  fromNodeId: 'f',
  location: { projectId: 'p', path: 'a.js', startLine: 1, endLine: 1 },
  snippet: '',
  producer: 't',
  url,
  ...(method ? { method } : {}),
  ...(baseHint ? { baseHint } : {}),
});

const endpoints = [
  { nodeId: 'list', method: 'GET', path: '/api/orders' },
  { nodeId: 'get', method: 'GET', path: '/api/orders/:id' },
  { nodeId: 'new', method: 'GET', path: '/api/orders/new' },
  { nodeId: 'del', method: 'DELETE', path: '/api/orders/:id' },
];

describe('normalizePath', () => {
  it.each([
    ['/api/orders/{}', ['api', 'orders', '*']],
    ['/api/orders/:id/', ['api', 'orders', '*']],
    ['http://localhost:3000/API/Orders/{id}?x=1#top', ['api', 'orders', '*']],
    ['{}/orders', ['*', 'orders']],
  ])('%s', (input, segments) => {
    expect(normalizePath(input).segments).toEqual(segments);
  });

  it('flags non-local hosts as external', () => {
    expect(normalizePath('https://api.stripe.com/v1/charges').externalHost).toBe('api.stripe.com');
  });
});

describe('matchHttpCall', () => {
  it('matches exact paths and respects the method', () => {
    const [best, ...rest] = matchHttpCall(ref('/api/orders', 'GET'), endpoints);
    expect(best).toMatchObject({ target: { nodeId: 'list' }, score: 1 });
    expect(rest).toEqual([]);
  });

  it('ranks a parameter route for a dynamic call', () => {
    const matches = matchHttpCall(ref('/api/orders/{}', 'GET'), endpoints);
    expect(matches.map((m) => [m.target.nodeId, m.score])).toEqual([
      ['get', 1],
      ['new', 0.7],
    ]);
  });

  it('prefers a literal route over a parameter route', () => {
    const matches = matchHttpCall(ref('/api/orders/new', 'GET'), endpoints);
    expect(matches.map((m) => m.target.nodeId)).toEqual(['new', 'get']);
  });

  it('suffix-matches when a base hides a prefix', () => {
    const [best] = matchHttpCall(ref('/orders', 'GET', 'API_URL'), endpoints);
    expect(best).toMatchObject({ target: { nodeId: 'list' }, score: 0.6 });
  });

  it('never matches external hosts', () => {
    expect(matchHttpCall(ref('https://example.com/api/orders', 'GET'), endpoints)).toEqual([]);
  });
});
