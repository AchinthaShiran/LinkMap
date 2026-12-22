import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { kotlinPlugin } from '../src/index.js';

const run = (source: string) =>
  extractSource({
    source,
    path: 'app/src/main/java/ui/Orders.kt',
    types: [],
    plugins: [kotlinPlugin],
  });

describe('lang-kotlin', () => {
  it('declares classes, methods and composables', async () => {
    const facts = await run(`
package ui
class OrdersViewModel(private val repo: Repo) {
  fun refresh() { repo.loadOrders() }
  private fun log() {}
}
@Composable
fun OrdersScreen(vm: OrdersViewModel) { vm.refresh(); Text("x") }
`);
    const declared = facts.nodes
      .filter((n) => n.kind !== 'file')
      .map((n) => `${n.kind} ${n.qualifiedName.split('#')[1]}`);
    expect(declared).toEqual([
      'class OrdersViewModel',
      'function OrdersViewModel.refresh',
      'function OrdersViewModel.log',
      'component OrdersScreen',
    ]);
  });

  it('records calls by name with project scope', async () => {
    const facts = await run(`
fun load(api: Api) { api.listOrders(); helper(); a.b.deep() }
fun helper() {}
`);
    const refs = facts.references.map((r) => (r.type === 'symbol' ? [r.name, r.scope] : []));
    expect(refs).toEqual([
      ['listOrders', 'project'],
      ['helper', 'project'],
      ['deep', 'project'],
    ]);
  });
});
