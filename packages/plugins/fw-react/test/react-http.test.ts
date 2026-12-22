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

  it('ignores member calls that do not look like HTTP', async () => {
    expect(await httpCalls(`const m = new Map(); m.get(key);`)).toEqual([]);
  });

  it('only applies to react projects', () => {
    expect(
      reactHttpPlugin.appliesTo({ id: 'x', name: 'x', rootPath: '/', types: ['express-service'] }),
    ).toBe(false);
  });
});
