import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { FolderListing } from '@linkmap/api-contract';
import { NotFound } from './errors.js';

const HIDDEN_FOLDERS = new Set(['node_modules', '__pycache__', 'dist', 'build', 'target', 'venv']);

/** Sub-folders of `path`, or the drives / filesystem root when no path is given. */
export async function listFolders(path: string | undefined): Promise<FolderListing> {
  const home = homedir();
  if (!path) {
    const roots =
      process.platform === 'win32'
        ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
            .split('')
            .map((d) => `${d}:\\`)
            .filter((d) => existsSync(d))
        : ['/'];
    return {
      path: null,
      parent: null,
      home,
      folders: roots.map((r) => ({ name: r, path: r, isRepo: false })),
    };
  }
  const dir = resolve(path);
  if (!existsSync(dir)) throw new NotFound(`No such folder: ${dir}`);
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const folders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !HIDDEN_FOLDERS.has(e.name))
    .map((e) => ({
      name: e.name,
      path: join(dir, e.name),
      isRepo: existsSync(join(dir, e.name, '.git')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const parent = dirname(dir);
  return { path: dir, parent: parent === dir ? null : parent, home, folders };
}
