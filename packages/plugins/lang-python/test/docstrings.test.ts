import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { pythonPlugin } from '../src/index.js';

const doc = async (source: string, name: string) =>
  (await extractSource({ source, path: 'app/x.py', plugins: [pythonPlugin] })).nodes.find(
    (n) => n.name === name,
  )?.props.doc;

describe('Python docstrings', () => {
  it('keeps a function docstring without its quotes or indentation', async () => {
    const source = [
      'def total(order):',
      '    """Sum of line prices in cents.',
      '',
      '    Discounts are applied before tax.',
      '    """',
      '    return 0',
    ].join('\n');
    expect(await doc(source, 'total')).toBe(
      'Sum of line prices in cents.\n\nDiscounts are applied before tax.',
    );
  });

  it('reads a class docstring and ignores a plain string later in the body', async () => {
    expect(await doc('class Cart:\n    """Items a user plans to buy."""\n', 'Cart')).toBe(
      'Items a user plans to buy.',
    );
    expect(await doc('def f():\n    x = 1\n    "not a docstring"\n', 'f')).toBeUndefined();
  });
});
