import type { HttpCallReference } from '@linkmap/domain';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { reactHttpPlugin } from '../src/index.js';

async function httpCalls(source: string) {
  const facts = await extractSource({
    source,
    types: ['react-app'],
    plugins: [typescriptPlugin, reactHttpPlugin],
  });
  const names = new Map(facts.nodes.map((n) => [n.id, n.name]));
  return facts.references
    .filter((r): r is HttpCallReference => r.type === 'http')
    .map((r) => ({
      from: names.get(r.fromNodeId),
      method: r.method,
      url: r.url,
      baseHint: r.baseHint,
    }));
}

describe('fw-react http calls', () => {
  it('finds fetch with method and attributes it to the component', async () => {
    const calls = await httpCalls(`
      export function Checkout({ id }) {
        const submit = () => fetch(\`/api/orders/\${id}/pay\`, { method: 'POST' });
        return <button onClick={submit}>Pay</button>;
      }`);
    expect(calls).toEqual([
      { from: 'submit', method: 'POST', url: '/api/orders/{}/pay', baseHint: undefined },
    ]);
  });

  it('handles axios and axios.create clients with a base URL', async () => {
    const calls = await httpCalls(`
      import axios from 'axios';
      const api = axios.create({ baseURL: import.meta.env.VITE_API_URL + '/api' });
      export const listOrders = () => api.get('/orders');
      export const remove = (id) => axios.delete('/api/orders/' + id);`);
    expect(calls).toEqual([
      { from: 'listOrders', method: 'GET', url: '/api/orders', baseHint: 'VITE_API_URL' },
      { from: 'remove', method: 'DELETE', url: '/api/orders/{}', baseHint: undefined },
    ]);
  });

  it('finds awaited calls with type arguments', async () => {
    const calls = await httpCalls(`
      export async function load() {
        const res = await api.post<{ content: Block[] }>('/api/v1/plan/items/content', { a: 1 });
        return res.content;
      }`);
    expect(calls).toMatchObject([
      { from: 'load', method: 'POST', url: '/api/v1/plan/items/content' },
    ]);
  });

  it('ignores member calls that do not look like HTTP', async () => {
    expect(await httpCalls(`const m = new Map(); m.get(key);`)).toEqual([]);
  });

  it('only applies to react projects', () => {
    expect(
      reactHttpPlugin.appliesTo({ id: 'x', name: 'x', rootPath: '/', types: ['express-service'] }),
    ).toBe(false);
  });
});

describe('HTTP wrappers', () => {
  async function run(source: string, path = 'src/api/client.ts') {
    const facts = await extractSource({
      source,
      path,
      types: ['react-app'],
      plugins: [typescriptPlugin, reactHttpPlugin],
    });
    const names = new Map(facts.nodes.map((n) => [n.id, n.name]));
    return {
      facts,
      calls: facts.references
        .filter((r): r is HttpCallReference => r.type === 'http')
        .map((r) => ({ from: names.get(r.fromNodeId), method: r.method, url: r.url, via: r.via })),
    };
  }

  it('marks wrappers, follows chains and reports their call sites instead of the inner fetch', async () => {
    const { facts, calls } = await run(`
      const BASE_URL = import.meta.env.VITE_API_URL;
      export async function apiFetch(path: string, options: RequestInit = {}) {
        return fetch(\`\${BASE_URL}\${path}\`, { ...options });
      }
      export async function request<T>(path: string, options = {}) {
        const res = await apiFetch(path, options);
        return res.json() as Promise<T>;
      }
      export const loadUsage = () => request('/api/v1/usage');
      export const wipe = () => apiFetch('/api/v1/account/data', { method: 'DELETE' });
      const label = (path: string) => path.toUpperCase();
      label('/not/a/call');`);
    const wrappers = facts.nodes.filter((n) => n.props.httpWrapper).map((n) => n.name);
    expect(wrappers.sort()).toEqual(['apiFetch', 'request']);
    expect(calls).toEqual([
      { from: 'loadUsage', method: 'GET', url: '/api/v1/usage', via: undefined },
      { from: 'wipe', method: 'DELETE', url: '/api/v1/account/data', via: undefined },
    ]);
  });

  it('reports calls to imported functions as conditional on them being wrappers', async () => {
    const { calls } = await run(
      `import { apiFetch } from './client';
       import { format } from 'date-fns';
       export const analyze = (form) => apiFetch('/api/v1/interview-prep/analyze', { method: 'POST', body: form });
       format('/2024/01');`,
      'src/api/jobsApi.ts',
    );
    expect(calls).toEqual([
      {
        from: 'analyze',
        method: 'POST',
        url: '/api/v1/interview-prep/analyze',
        via: { name: 'apiFetch', importedFrom: './client' },
      },
    ]);
  });
});
