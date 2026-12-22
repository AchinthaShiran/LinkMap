import { existsSync } from 'node:fs';
import type { WorkspaceSummary } from '@linkmap/api-contract';
import { SettingsStore } from '@linkmap/assistant';
import type { GraphRepository } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import type { Indexer } from '@linkmap/indexer';
import { type NoteStore, SqliteNoteStore } from '@linkmap/memory';
import {
  adoptOldNotes,
  databasePath,
  makeIndexer,
  memoryPath,
  type WorkspaceEntry,
  WorkspaceRegistry,
} from '@linkmap/workspaces';

export interface WorkspaceHandle {
  entry: WorkspaceEntry;
  repo: GraphRepository;
  indexer: Indexer;
  /** Notes agents and people keep about this workspace (ADR-0023). */
  notes: NoteStore;
  /** Set while a scan runs, so a second scan of the same workspace is refused. */
  scanning?: Promise<unknown>;
}

export class WorkspaceNotFound extends Error {}
export class WorkspaceMissing extends Error {}

/** All registered workspaces, each database opened on first use (ADR-0006). */
export class WorkspaceHub {
  private readonly open = new Map<string, WorkspaceHandle>();

  constructor(
    readonly registry: WorkspaceRegistry = new WorkspaceRegistry(),
    private readonly indexerFor: (repo: GraphRepository, workspaceId: string) => Indexer = (
      repo,
      workspaceId,
    ) =>
      // Read at each scan, so the workspace's "doc comments" switch applies to the next one.
      makeIndexer(repo, {
        docComments: () => !new SettingsStore(registry.home).read().docsOff.includes(workspaceId),
      }),
  ) {}

  get(id: string): WorkspaceHandle {
    const cached = this.open.get(id);
    if (cached) return cached;
    const entry = this.registry.get(id);
    if (!entry) throw new WorkspaceNotFound(`No workspace with id ${id}`);
    if (!existsSync(databasePath(entry.path))) {
      throw new WorkspaceMissing(`The folder for "${entry.name}" is gone: ${entry.path}`);
    }
    const repo = new SqliteGraphRepository(databasePath(entry.path));
    adoptOldNotes(entry.path);
    const handle: WorkspaceHandle = {
      entry,
      repo,
      indexer: this.indexerFor(repo, id),
      notes: new SqliteNoteStore(memoryPath(entry.path), { kind: 'workspace', id: entry.id }),
    };
    this.open.set(id, handle);
    return handle;
  }

  summaries(): WorkspaceSummary[] {
    return this.registry.list().map((entry) => {
      const base = {
        id: entry.id,
        name: entry.name,
        path: entry.path,
        managed: this.registry.isManaged(entry),
      };
      try {
        const { repo } = this.get(entry.id);
        const stats = repo.stats();
        return {
          ...base,
          missing: false,
          projects: repo.listProjects(),
          stats,
          toCheck: stats.unresolved + (stats.byConfidence.inferred ?? 0),
        };
      } catch (error) {
        if (!(error instanceof WorkspaceMissing)) throw error;
        return { ...base, missing: true, projects: [], toCheck: 0 };
      }
    });
  }

  create(name: string): WorkspaceEntry {
    return this.registry.createManaged(name);
  }

  remove(id: string): boolean {
    this.release(id);
    return this.registry.remove(id);
  }

  close(): void {
    for (const id of [...this.open.keys()]) this.release(id);
  }

  private release(id: string): void {
    this.open.get(id)?.repo.close();
    this.open.get(id)?.notes.close();
    this.open.delete(id);
  }
}
