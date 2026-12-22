import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.js';

const FIXTURE = resolve(import.meta.dirname, '../../../fixtures/shop');

describe('linkmap CLI', () => {
  let dir: string;
  const cli = async (...argv: string[]) => {
    const lines: string[] = [];
    const code = await run(argv, dir, (l = '') => lines.push(stripVTControlCharacters(l)));
    return { code, out: lines.join('\n') };
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'linkmap-cli-'));
    // Copy sources only: a developer may have a .linkmap workspace in the fixture.
    await cp(FIXTURE, dir, { recursive: true, filter: (src) => !src.includes('.linkmap') });
    expect((await cli('init', '--name', 'shop')).code).toBe(0);
    expect((await cli('add', 'web', 'api')).out).toContain('Added api (express-service, node)');
    expect((await cli('scan')).out).toContain(
      'HTTP links: 0 confirmed, 6 detected, 0 inferred, 1 unresolved',
    );
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('traces a component to its backend handler', async () => {
    const { out } = await cli('trace', 'Checkout', 'src/controllers/orders.js#createOrder');
    expect(out).toContain('http_calls detected → endpoint POST /api/orders');
    expect(out).toContain('function createOrder  (src/controllers/orders.js:9)');
  });

  it('explains ambiguous names', async () => {
    const { code, out } = await cli('show', 'createOrder');
    expect(code).toBe(1);
    expect(out).toContain('matches 2 nodes');
  });

  it('confirms and rejects through decisions that survive a rescan', async () => {
    const refId = /unresolved (\w+)/.exec((await cli('review')).out)?.[1];
    expect(refId).toBeDefined();
    expect((await cli('reject', refId as string)).out).toContain('Rejected');
    await cli('scan');
    expect((await cli('review')).out).toBe('Nothing to review.');
  });

  it('keeps the workspace folder out of git', async () => {
    const { readFile } = await import('node:fs/promises');
    expect((await readFile(join(dir, '.linkmap', '.gitignore'), 'utf8')).trim()).toBe('*');
  });

  it('registers the workspace so serve and workspaces can find it', async () => {
    const { out } = await cli('workspaces');
    expect(out).toContain(dir);
  });

  it('prints its version', async () => {
    expect((await cli('--version')).out).toBe('1.0.0');
  });

  it('refuses to init twice', async () => {
    expect((await cli('init')).code).toBe(1);
  });
});
