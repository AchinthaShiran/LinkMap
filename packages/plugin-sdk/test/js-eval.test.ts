import { describe, expect, it } from 'vitest';
import { collectConstants, collectImports, evaluateString, parseSource } from '../src/index.js';

async function evalExpr(source: string) {
  const { tree } = await parseSource('tsx', source);
  const root = tree.rootNode;
  const call = root.descendantsOfType('call_expression').at(-1)!;
  const arg = call.childForFieldName('arguments')!.namedChildren[0]!;
  return evaluateString(arg, collectConstants(root));
}

describe('evaluateString', () => {
  it.each([
    ["f('/api/orders')", { value: '/api/orders' }],
    ['f(`/api/orders/${id}`)', { value: '/api/orders/{}' }],
    ["f('/api/orders/' + id + '/items')", { value: '/api/orders/{}/items' }],
    ["const BASE = '/api'; f(BASE + '/orders')", { value: '/api/orders' }],
    ['const P = `/orders`; f(`/api${P}`)', { value: '/api/orders' }],
    ["f(`/api/v1/usage${fresh ? '?fresh=true' : ''}`)", { value: '/api/v1/usage' }],
    ["f(`/api/${admin ? 'admin' : 'users'}`)", { value: '/api/{}' }],
  ])('%s', async (source, expected) => {
    expect(await evalExpr(source)).toEqual(expected);
  });

  it('separates an env base from the path', async () => {
    expect(await evalExpr('f(`${import.meta.env.VITE_API_URL}/orders`)')).toEqual({
      value: '/orders',
      baseHint: 'VITE_API_URL',
    });
    expect(
      await evalExpr("const API_URL = process.env.API_URL; f(API_URL + '/orders/' + id)"),
    ).toEqual({
      value: '/orders/{}',
      baseHint: 'API_URL',
    });
  });

  it('returns undefined for non-strings', async () => {
    expect(await evalExpr('f({ a: 1 })')).toBeUndefined();
  });
});

describe('collectImports', () => {
  it('maps local names to module specifiers', async () => {
    const { tree } = await parseSource(
      'tsx',
      "import A from './a'; import { B, C as D } from '../b'; import * as E from 'e';",
    );
    expect(Object.fromEntries(collectImports(tree.rootNode))).toEqual({
      A: './a',
      B: '../b',
      D: '../b',
      E: 'e',
    });
  });
});

describe('collectImports with require', () => {
  it('maps CommonJS requires', async () => {
    const { tree } = await parseSource(
      'javascript',
      "const express = require('express'); const { a, b: c } = require('./m');",
    );
    expect(Object.fromEntries(collectImports(tree.rootNode))).toEqual({
      express: 'express',
      a: './m',
      c: './m',
    });
  });
});
