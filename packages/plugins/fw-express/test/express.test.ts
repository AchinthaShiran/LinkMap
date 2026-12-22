import type { SymbolReference } from '@linkmap/domain';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { expressPlugin } from '../src/index.js';

const run = (source: string) =>
  extractSource({
    source,
    path: 'src/routes.js',
    types: ['express-service'],
    plugins: [typescriptPlugin, expressPlugin],
  });

describe('fw-express', () => {
  it('declares endpoints and links named handlers', async () => {
    const facts = await run(`
      import { Router } from 'express';
      import { getOrder } from '../controllers/orders.js';
      const router = Router();
      router.get('/:id', auth, getOrder);
      router.post('/', async (req, res) => res.json(await createOrder(req.body)));
      export default router;`);

    const endpoints = facts.nodes.filter((n) => n.kind === 'endpoint').map((n) => n.name);
    expect(endpoints).toEqual(['GET /:id', 'POST /']);

    const handlerRef = facts.references.find(
      (r): r is SymbolReference => r.type === 'symbol' && r.name === 'getOrder',
    );
    expect(handlerRef?.importedFrom).toBe('../controllers/orders.js');

    // Calls inside an inline handler belong to the endpoint.
    const post = facts.nodes.find((n) => n.name === 'POST /')!;
    const inline = facts.references.find((r) => r.type === 'symbol' && r.name === 'createOrder');
    expect(inline?.fromNodeId).toBe(post.id);

    const file = facts.nodes.find((n) => n.kind === 'file')!;
    expect(file.props.express).toEqual({
      mounts: [],
      routers: ['router'],
      defaultExport: 'router',
    });
  });

  it('records router mounts', async () => {
    const facts = await run(`
      const express = require('express');
      const orders = require('./routes/orders');
      import payments from './routes/payments.js';
      const app = express();
      app.use(express.json());
      app.use('/api/payments', payments);`);
    const file = facts.nodes.find((n) => n.kind === 'file')!;
    expect((file.props.express as { mounts: unknown[] }).mounts).toEqual([
      {
        prefix: '/api/payments',
        router: 'payments',
        mountedOn: 'app',
        importedFrom: './routes/payments.js',
      },
    ]);
  });
});
