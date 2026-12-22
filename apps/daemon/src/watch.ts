import { type FSWatcher, watch } from 'node:fs';
import type { LiveStatus } from '@linkmap/api-contract';
import { ALWAYS_SKIPPED } from '@linkmap/indexer';
import type { AuditLog } from './audit.js';
import type { WorkspaceHub } from './hub.js';
import { scanWorkspace } from './scan.js';

const QUIET_MS = 1000;
const MAX_WAIT_MS = 5000;
const SYNC_MS = 10_000;
const SKIPPED = new Set(ALWAYS_SKIPPED);

/** True when a changed path is inside a folder LinkMap never indexes. */
export function ignoredChange(relative: string): boolean {
  return relative.split(/[\\/]/).some((part) => SKIPPED.has(part));
}

interface Watched {
  watchers: Map<string, FSWatcher>;
  timer?: NodeJS.Timeout;
  firstChange?: number;
  pending: boolean;
}

/**
 * Keeps every workspace's map current: watches each repository folder, and a moment after
 * files stop changing runs an incremental scan (only changed files are re-read) and relinks.
 * Open pages see the result through the change stream. Repositories added or removed anywhere,
 * including from the CLI, are picked up within SYNC_MS.
 */
export class LiveWatcher {
  private readonly workspaces = new Map<string, Watched>();
  private readonly status = new Map<string, LiveStatus>();
  private sync?: NodeJS.Timeout;

  constructor(
    private readonly hub: WorkspaceHub,
    private readonly options: {
      audit?: AuditLog;
      log?: (message: string) => void;
      quietMs?: number;
      maxWaitMs?: number;
    } = {},
  ) {}

  start(syncMs = SYNC_MS): void {
    this.refresh();
    this.sync = setInterval(() => this.refresh(), syncMs);
    this.sync.unref();
  }

  stop(): void {
    if (this.sync) clearInterval(this.sync);
    for (const w of this.workspaces.values()) {
      if (w.timer) clearTimeout(w.timer);
      for (const watcher of w.watchers.values()) watcher.close();
    }
    this.workspaces.clear();
  }

  statusOf(id: string): LiveStatus {
    return (
      this.status.get(id) ?? { watching: false, repositories: 0, lastScanAt: null, lastError: null }
    );
  }

  /** Matches the watched folders to the registered workspaces and their repositories. */
  refresh(): void {
    const ids = new Set(this.hub.registry.list().map((e) => e.id));
    for (const [id, w] of this.workspaces) {
      if (ids.has(id)) continue;
      for (const watcher of w.watchers.values()) watcher.close();
      this.workspaces.delete(id);
      this.status.delete(id);
    }
    for (const id of ids) {
      let roots: string[];
      try {
        roots = this.hub
          .get(id)
          .repo.listProjects()
          .map((p) => p.rootPath);
      } catch {
        continue; // Missing folder: nothing to watch.
      }
      const w = this.workspaces.get(id) ?? { watchers: new Map(), pending: false };
      this.workspaces.set(id, w);
      for (const [root, watcher] of w.watchers) {
        if (roots.includes(root)) continue;
        watcher.close();
        w.watchers.delete(root);
      }
      for (const root of roots) {
        if (w.watchers.has(root)) continue;
        try {
          const watcher = watch(root, { recursive: true }, (_event, file) => {
            if (file && ignoredChange(String(file))) return;
            this.changed(id);
          });
          watcher.on('error', () => {
            watcher.close();
            w.watchers.delete(root);
          });
          w.watchers.set(root, watcher);
        } catch {
          // The folder may be gone or unreadable; the next refresh tries again.
        }
      }
      const current = this.statusOf(id);
      this.status.set(id, {
        ...current,
        watching: w.watchers.size > 0,
        repositories: w.watchers.size,
      });
    }
  }

  private changed(id: string): void {
    const w = this.workspaces.get(id);
    if (!w) return;
    const now = Date.now();
    w.firstChange ??= now;
    if (w.timer) clearTimeout(w.timer);
    const quiet = this.options.quietMs ?? QUIET_MS;
    const maxWait = this.options.maxWaitMs ?? MAX_WAIT_MS;
    const delay = Math.max(0, Math.min(quiet, w.firstChange + maxWait - now));
    w.timer = setTimeout(() => void this.rescan(id), delay);
  }

  private async rescan(id: string): Promise<void> {
    const w = this.workspaces.get(id);
    if (!w) return;
    w.timer = undefined;
    w.firstChange = undefined;
    let handle: ReturnType<WorkspaceHub['get']>;
    try {
      handle = this.hub.get(id);
    } catch {
      return;
    }
    if (handle.scanning) {
      // A scan is already running; look again once it ends.
      w.pending = true;
      await handle.scanning.catch(() => null);
      if (w.pending) {
        w.pending = false;
        this.changed(id);
      }
      return;
    }
    try {
      const result = await scanWorkspace(handle);
      this.status.set(id, {
        ...this.statusOf(id),
        lastScanAt: new Date().toISOString(),
        lastError: null,
      });
      if (result.indexed + result.removed > 0) {
        this.options.audit?.record({
          actorKind: 'system',
          actor: 'LinkMap',
          action: 'scan.auto',
          workspace: id,
          target: null,
          detail: {
            indexed: result.indexed,
            removed: result.removed,
            durationMs: result.durationMs,
          },
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.status.set(id, { ...this.statusOf(id), lastError: message });
      this.options.log?.(`Automatic scan of ${id} failed: ${message}`);
    }
  }
}
