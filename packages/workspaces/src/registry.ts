import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { stableId } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';

export const WORKSPACE_DIR = '.linkmap';
export const DB_FILE = 'workspace.db';
/** Notes live in their own file so rescans and graph rebuilds never touch them. */
export const MEMORY_FILE = 'memory.db';

export interface WorkspaceEntry {
  id: string;
  name: string;
  /** Folder that contains `.linkmap/`. */
  path: string;
  createdAt: string;
}

/** `LINKMAP_HOME`, else `~/.linkmap`. Holds the registry and UI-created workspaces. */
export function linkmapHome(): string {
  return resolve(process.env.LINKMAP_HOME || join(homedir(), '.linkmap'));
}

export function databasePath(folder: string): string {
  return join(resolve(folder), WORKSPACE_DIR, DB_FILE);
}

export function memoryPath(folder: string): string {
  return join(resolve(folder), WORKSPACE_DIR, MEMORY_FILE);
}

/** Moves memory saved before "notes" became "memory" (notes.db) to its new name, once. */
export function adoptOldNotes(folder: string): void {
  const dir = join(resolve(folder), WORKSPACE_DIR);
  const old = join(dir, 'notes.db');
  if (!existsSync(old) || existsSync(memoryPath(folder))) return;
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(old + suffix)) renameSync(old + suffix, memoryPath(folder) + suffix);
  }
}

export function workspaceExists(folder: string): boolean {
  return existsSync(databasePath(folder));
}

/** Creates the database and keeps `.linkmap/` out of git, wherever it lives. */
export function createWorkspaceAt(folder: string, name: string): SqliteGraphRepository {
  const repo = new SqliteGraphRepository(databasePath(folder));
  repo.createWorkspace(name);
  writeFileSync(join(resolve(folder), WORKSPACE_DIR, '.gitignore'), '*\n');
  return repo;
}

export function workspaceIdFor(folder: string): string {
  const path = resolve(folder);
  return stableId('workspace-folder', process.platform === 'win32' ? path.toLowerCase() : path);
}

/**
 * The list of workspaces this user has, stored as JSON in linkmapHome().
 * See ADR-0006. Reads the file on every call so CLI and daemon stay in step.
 */
export class WorkspaceRegistry {
  readonly home: string;
  private readonly file: string;

  constructor(home = linkmapHome()) {
    this.home = home;
    this.file = join(home, 'workspaces.json');
  }

  list(): WorkspaceEntry[] {
    if (!existsSync(this.file)) return [];
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as { workspaces?: WorkspaceEntry[] };
      return Array.isArray(data.workspaces) ? data.workspaces : [];
    } catch {
      // Keep the unreadable file for the user and start again rather than refusing to run.
      renameSync(this.file, `${this.file}.broken-${Date.now()}`);
      return [];
    }
  }

  get(id: string): WorkspaceEntry | undefined {
    return this.list().find((w) => w.id === id);
  }

  /** Adds a folder that already holds a workspace; returns the existing entry if present. */
  register(folder: string, name: string): WorkspaceEntry {
    const id = workspaceIdFor(folder);
    const all = this.list();
    const existing = all.find((w) => w.id === id);
    if (existing) return existing;
    const entry: WorkspaceEntry = {
      id,
      name,
      path: resolve(folder),
      createdAt: new Date().toISOString(),
    };
    this.save([...all, entry]);
    return entry;
  }

  /** Creates a workspace managed by LinkMap under linkmapHome()/workspaces. */
  createManaged(name: string): WorkspaceEntry {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('A workspace needs a name.');
    const slug = slugify(trimmed);
    let folder = join(this.home, 'workspaces', slug);
    for (let i = 2; existsSync(folder); i++) folder = join(this.home, 'workspaces', `${slug}-${i}`);
    mkdirSync(folder, { recursive: true });
    createWorkspaceAt(folder, trimmed).close();
    return this.register(folder, trimmed);
  }

  /** True when LinkMap created the folder, so it may also delete it. */
  isManaged(entry: WorkspaceEntry): boolean {
    const rel = relative(join(this.home, 'workspaces'), entry.path);
    return rel !== '' && !rel.startsWith('..') && !rel.includes(':');
  }

  /** Removes from the list; managed workspaces are also deleted from disk. Repos are never touched. */
  remove(id: string): boolean {
    const all = this.list();
    const entry = all.find((w) => w.id === id);
    if (!entry) return false;
    this.save(all.filter((w) => w.id !== id));
    if (this.isManaged(entry)) rmSync(entry.path, { recursive: true, force: true });
    return true;
  }

  private save(workspaces: WorkspaceEntry[]): void {
    mkdirSync(this.home, { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify({ version: 1, workspaces }, null, 2)}\n`);
    renameSync(tmp, this.file);
  }
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || basename('workspace');
}
