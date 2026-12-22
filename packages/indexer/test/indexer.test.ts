import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Indexer } from '../src/index.js';

const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/shop');

describe('Indexer', () => {
  let dir: string;
  let repo: SqliteGraphRepository;
  let indexer: Indexer;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'linkmap-'));
    await cp(FIXTURE, dir, { recursive: true });
    repo = new SqliteGraphRepository(':memory:');
    repo.createWorkspace('shop');
    indexer = new Indexer({
      repository: repo,
      plugins: [typescriptPlugin, reactHttpPlugin, expressPlugin],
      detectors: [reactDetector, expressDetector],
    });
  });
  afterEach(async () => {
    repo.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('detects project types and indexes files', async () => {
    const web = await indexer.addProject(join(dir, 'web'));
    const api = await indexer.addProject(join(dir, 'api'));
    expect(web.types).toEqual(['node', 'react-app']);
    expect(api.types).toEqual(['express-service', 'node']);

    const summary = await indexer.indexAll();
    expect(summary).toMatchObject({ indexed: 12, unchanged: 0, removed: 0, errors: [] });
    expect(repo.findNodes({ kind: 'endpoint' })).toHaveLength(7);
  });

  it('skips unchanged files and removes deleted ones', async () => {
    await indexer.addProject(join(dir, 'web'));
    await indexer.indexAll();

    await writeFile(
      join(dir, 'web/src/components/CartSummary.jsx'),
      'export const CartSummary = () => null;',
    );
    await rm(join(dir, 'web/src/components/ProductCard.jsx'));
    const second = await indexer.indexAll();
    expect(second).toMatchObject({ indexed: 1, unchanged: 3, removed: 1 });
    expect(repo.findNodes({ name: 'ProductCard' })).toHaveLength(0);
  });

  it('honours .gitignore', async () => {
    await writeFile(join(dir, 'web/.gitignore'), 'src/components/\n');
    await indexer.addProject(join(dir, 'web'));
    const summary = await indexer.indexAll();
    expect(summary.indexed).toBe(3);
  });
});
