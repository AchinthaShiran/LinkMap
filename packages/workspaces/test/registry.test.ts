import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkspaceAt, WorkspaceRegistry, workspaceExists } from '../src/index.js';

describe('WorkspaceRegistry', () => {
  let home: string;
  let registry: WorkspaceRegistry;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'linkmap-home-'));
    registry = new WorkspaceRegistry(home);
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  it('registers a folder once', () => {
    const folder = join(home, 'shop');
    mkdirSync(folder);
    createWorkspaceAt(folder, 'shop').close();
    const a = registry.register(folder, 'shop');
    const b = registry.register(`${folder}/`, 'other name');
    expect(b.id).toBe(a.id);
    expect(registry.list()).toHaveLength(1);
  });

  it('creates managed workspaces with unique folders and deletes them on remove', () => {
    const one = registry.createManaged('Skill Up');
    const two = registry.createManaged('Skill Up');
    expect(one.path).not.toBe(two.path);
    expect(workspaceExists(one.path)).toBe(true);
    expect(registry.isManaged(one)).toBe(true);

    registry.remove(one.id);
    expect(existsSync(one.path)).toBe(false);
    expect(registry.list().map((w) => w.id)).toEqual([two.id]);
  });

  it('never deletes a folder it did not create', () => {
    const folder = join(home, '..', `linkmap-user-${Date.now()}`);
    mkdirSync(folder);
    try {
      createWorkspaceAt(folder, 'mine').close();
      const entry = registry.register(folder, 'mine');
      expect(registry.isManaged(entry)).toBe(false);
      registry.remove(entry.id);
      expect(workspaceExists(folder)).toBe(true);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('rejects empty names', () => {
    expect(() => registry.createManaged('   ')).toThrow(/name/);
  });

  it('keeps a broken registry file and starts empty', () => {
    writeFileSync(join(home, 'workspaces.json'), '{ not json');
    expect(registry.list()).toEqual([]);
    expect(readdirSync(home).some((f) => f.startsWith('workspaces.json.broken-'))).toBe(true);
  });
});
