import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { typescriptPlugin } from '../src/index.js';

describe('lang-typescript', () => {
  it('declares functions, components, classes and methods', async () => {
    const facts = await extractSource({
      plugins: [typescriptPlugin],
      source: `
        import { OrderRow } from './OrderRow';
        export function OrderList({ orders }) { return <ul>{orders.map(o => <OrderRow o={o} />)}</ul>; }
        const total = (orders) => sum(orders);
        export class OrderService { create(input) { return save(input); } }`,
    });
    const declared = facts.nodes.filter((n) => n.kind !== 'file').map((n) => `${n.kind}:${n.name}`);
    expect(declared).toEqual([
      'component:OrderList',
      'function:total',
      'class:OrderService',
      'function:create',
    ]);

    const renders = facts.references.find((r) => r.type === 'symbol' && r.kind === 'renders');
    expect(renders).toMatchObject({ name: 'OrderRow', importedFrom: './OrderRow' });
  });
});

describe('lang-typescript JSX handlers', () => {
  it('treats onX={fn} as a call from the component', async () => {
    const facts = await extractSource({
      plugins: [typescriptPlugin],
      source: `export function Checkout() { function pay() {} return <button onClick={pay} title={x} />; }`,
    });
    const checkout = facts.nodes.find((n) => n.name === 'Checkout')!;
    const calls = facts.references.filter((r) => r.type === 'symbol' && r.kind === 'calls');
    expect(calls).toMatchObject([{ name: 'pay', fromNodeId: checkout.id }]);
  });
});
