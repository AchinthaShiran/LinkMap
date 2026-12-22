import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { expressPlugin } from '@linkmap/plugin-fw-express';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { extractSource } from '@linkmap/plugin-sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Indexer } from '../src/index.js';

const docs = async (source: string, path = 'src/x.ts') =>
  Object.fromEntries(
    (
      await extractSource({
        source,
        path,
        types: ['express-service'],
        plugins: [typescriptPlugin, expressPlugin],
      })
    ).nodes.map((n) => [n.name, n.props.doc]),
  );

describe('doc comments', () => {
  it('reads JSDoc above exported functions and arrow functions', async () => {
    const found = await docs(`
      /**
       * Prices in integer cents.
       * @returns the order total
       */
      export function total(order) { return 0; }

      /** Formats cents for display. */
      export const format = (cents) => String(cents);

      export function bare() {}`);
    expect(found.total).toBe('Prices in integer cents.\n@returns the order total');
    expect(found.format).toBe('Formats cents for display.');
    expect(found.bare).toBeUndefined();
  });

  it('reads line comments above an Express route', async () => {
    const found = await docs(
      `import { Router } from 'express';
      const router = Router();
      // Lists open orders for the signed-in user.
      // Paged by 20.
      router.get('/orders', (req, res) => res.json([]));`,
      'src/routes.js',
    );
    expect(found['GET /orders']).toBe('Lists open orders for the signed-in user.\nPaged by 20.');
  });

  it('skips tool directives, keeps nothing when the comment is not adjacent, redacts secrets', async () => {
    const found = await docs(`
      // eslint-disable-next-line no-console
      export function quiet() {}

      /** Not about the next function. */

      export function apart() {}

      /** Calls the API with key sk-ant-api03-abcdefghijklmnopqrstuvwxyz012345. */
      export function keyed() {}`);
    expect(found.quiet).toBeUndefined();
    expect(found.apart).toBeUndefined();
    expect(found.keyed).not.toContain('sk-ant-api03');
  });

  it('keeps nothing when turned off', async () => {
    const facts = await extractSource({
      source: '/** Documented. */\nexport function f() {}',
      path: 'src/x.ts',
      plugins: [typescriptPlugin],
      docs: false,
    });
    expect(facts.nodes.find((n) => n.name === 'f')?.props.doc).toBeUndefined();
  });
});

describe('Indexer with doc comments', () => {
  let dir: string;
  let repo: SqliteGraphRepository;
  let on = true;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'linkmap-docs-'));
    await mkdir(join(dir, 'src'));
    await writeFile(join(dir, 'package.json'), '{"name":"lib"}');
    await writeFile(
      join(dir, 'src/refunds.ts'),
      '/** Returns money to the card within five working days. */\nexport function issue() {}\n',
    );
    repo = new SqliteGraphRepository(':memory:');
    repo.createWorkspace('docs');
  });
  afterEach(async () => {
    repo.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('makes docs searchable, and drops them on the next scan when turned off', async () => {
    const indexer = new Indexer({
      repository: repo,
      plugins: [typescriptPlugin],
      detectors: [],
      docComments: () => on,
    });
    await indexer.addProject(dir);
    await indexer.indexAll();
    const [hit] = repo.searchNodes('card working days', 5);
    expect(hit?.name).toBe('issue');
    expect(hit?.props.doc).toContain('five working days');

    on = false;
    const summary = await indexer.indexAll();
    expect(summary.indexed).toBeGreaterThan(0); // The setting change re-extracts the file.
    expect(repo.searchNodes('card working days', 5)).toEqual([]);
    expect(repo.searchNodes('issue', 5)[0]?.props.doc).toBeUndefined();
  });
});
