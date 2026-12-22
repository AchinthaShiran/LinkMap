import { appendFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WorkspaceRegistry } from '@linkmap/workspaces';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WorkspaceHub } from '../src/hub.js';
import { scanWorkspace } from '../src/scan.js';
import { ignoredChange, LiveWatcher } from '../src/watch.js';

const until = async (check: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting for the map to update');
    await new Promise((r) => setTimeout(r, 100));
  }
};

describe('live map', () => {
  let hub: WorkspaceHub;
  let watcher: LiveWatcher;
  let id: string;
  let api: string;

  beforeAll(async () => {
    const root = mkdtempSync(join(tmpdir(), 'linkmap-live-'));
    cpSync(resolve(import.meta.dirname, '../../../fixtures/shop'), join(root, 'shop'), {
      recursive: true,
    });
    api = join(root, 'shop', 'api');
    hub = new WorkspaceHub(new WorkspaceRegistry(join(root, 'home')));
    id = hub.create('live').id;
    const handle = hub.get(id);
    await handle.indexer.addProject(join(root, 'shop', 'web'));
    await handle.indexer.addProject(api);
    await scanWorkspace(handle);
    watcher = new LiveWatcher(hub, { quietMs: 200, maxWaitMs: 1000 });
    watcher.start(60_000);
  });
  afterAll(() => {
    watcher.stop();
    hub.close();
  });

  const endpoints = () =>
    hub
      .get(id)
      .repo.findNodes({ kind: 'endpoint' })
      .map((n) => n.name);

  it('watches every repository', () => {
    expect(watcher.statusOf(id)).toMatchObject({ watching: true, repositories: 2 });
  });

  it('picks up a new endpoint a moment after the file is saved', async () => {
    expect(endpoints().join()).not.toContain('/api/coupons');
    appendFileSync(
      join(api, 'src', 'server.js'),
      "\napp.get('/api/coupons/:code', (_req, res) => res.json({}));\n",
    );
    await until(() => endpoints().some((n) => n.includes('/api/coupons')));
    await until(() => watcher.statusOf(id).lastScanAt !== null);
  });

  it('ignores folders LinkMap never indexes', () => {
    expect(ignoredChange(join('node_modules', 'x', 'index.js'))).toBe(true);
    expect(ignoredChange(join('.git', 'index'))).toBe(true);
    expect(ignoredChange(join('src', 'server.js'))).toBe(false);
    mkdirSync(join(api, 'node_modules'), { recursive: true });
    writeFileSync(join(api, 'node_modules', 'noise.js'), 'x');
  });
});
