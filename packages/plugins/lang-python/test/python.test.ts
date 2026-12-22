import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { pythonPlugin } from '../src/index.js';

const run = (source: string) =>
  extractSource({ source, path: 'app/orders.py', types: [], plugins: [pythonPlugin] });

describe('lang-python', () => {
  it('declares functions, classes and methods, marking private names', async () => {
    const facts = await run(`
class OrderService:
    def create(self, data):
        return self._save(data)

    def _save(self, data):
        pass

def list_orders():
    def inner():
        pass
    return []

def _helper():
    pass
`);
    const declared = facts.nodes
      .filter((n) => n.kind !== 'file')
      .map((n) => `${n.kind} ${n.qualifiedName.split('#')[1]} ${n.props?.exported ?? ''}`.trim());
    expect(declared).toEqual(
      expect.arrayContaining([
        'class OrderService',
        'function OrderService.create true',
        'function OrderService._save false',
        'function list_orders true',
        'function inner true',
        'function _helper false',
      ]),
    );
    // A function inside a function belongs to no class.
    expect(declared.join()).not.toContain('OrderService.inner');
  });

  it('records local calls but not calls to imported names', async () => {
    const facts = await run(`
from .db import save
import requests

def helper():
    pass

def handler():
    helper()
    save()
    requests.get("x")
    obj.method()
`);
    const calls = facts.references.flatMap((r) => (r.type === 'symbol' ? [r.name] : []));
    expect(calls).toContain('helper');
    expect(calls).not.toContain('save');
    expect(calls).not.toContain('get');
    expect(calls).not.toContain('method');
  });

  it('reads files with syntax errors without throwing', async () => {
    const facts = await run('def broken(:\n    pass\n\ndef fine():\n    pass\n');
    expect(facts.nodes.some((n) => n.name === 'fine')).toBe(true);
  });
});
