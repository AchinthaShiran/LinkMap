import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { javaPlugin } from '../src/index.js';

describe('lang-java', () => {
  it('declares types and methods, and records calls with the receiver type', async () => {
    const facts = await extractSource({
      source: `
public class OrderRepository {
  private final ShopApi api;
  public List<Order> load() { return api.listOrders(); }
  private void log(Logger logger) { logger.info("x"); helper(); }
}
interface ShopApi { List<Order> listOrders(); }`,
      path: 'app/src/main/java/a/OrderRepository.java',
      types: [],
      plugins: [javaPlugin],
    });
    expect(
      facts.nodes
        .filter((n) => n.kind !== 'file')
        .map((n) => `${n.kind} ${n.qualifiedName.split('#')[1]}`),
    ).toEqual([
      'class OrderRepository',
      'class ShopApi',
      'function OrderRepository.load',
      'function OrderRepository.log',
      'function ShopApi.listOrders',
    ]);
    expect(
      facts.references.map((r) =>
        r.type === 'symbol' ? `${r.name}:${r.receiverType ?? '-'}` : '',
      ),
    ).toEqual(['listOrders:ShopApi', 'info:Logger', 'helper:-']);
  });
});
