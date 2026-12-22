import { realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import {
  API_PREFIX,
  HookSessionQuery,
  type HookSessionResponse,
  MemoryQuery,
  type MemoryResponse,
  MemorySettingsBody,
  NoteBody,
  type NoteDto,
  NotePatchBody,
  type WorkspacePermissions,
  WorkspacePermissionsBody,
} from '@linkmap/api-contract';
import type { SettingsStore } from '@linkmap/assistant';
import {
  anchorStates,
  InvalidNote,
  memoryBrief,
  type Note,
  NoteNotFound,
  NoteSearch,
  type SearchHit,
  staleness,
} from '@linkmap/memory';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { NotFound } from './errors.js';
import type { WorkspaceHandle, WorkspaceHub } from './hub.js';

/** Memory for the web app: browse, search, write, restore; and what agents may do with it. */
export function registerMemoryRoutes(
  scoped: FastifyInstance,
  ws: (req: FastifyRequest) => WorkspaceHandle,
  settings: SettingsStore,
): void {
  const mayWrite = (id: string) => !settings.read().memoryReadOnly.includes(id);
  const dto = (h: WorkspaceHandle, note: Note, why?: string[]): NoteDto => {
    const stale = staleness(anchorStates(note, h.repo));
    return { ...withoutScope(note), ...(stale ? { stale } : {}), ...(why ? { why } : {}) };
  };

  scoped.get('/memory', async (req): Promise<MemoryResponse> => {
    const h = ws(req);
    const q = parse(MemoryQuery, req.query);
    const agentsMayWrite = mayWrite(h.entry.id);
    const remindAgents = !settings.read().memoryQuiet.includes(h.entry.id);
    if (q.q?.trim()) {
      const hits: SearchHit[] = await new NoteSearch([h.notes]).search({
        query: q.q,
        limit: 50,
        ...(q.kind ? { kind: q.kind } : {}),
      });
      return { notes: hits.map((x) => dto(h, x.note, x.why)), agentsMayWrite, remindAgents };
    }
    const notes = h.notes.list({
      includeArchived: q.archived === '1',
      ...(q.kind ? { kind: q.kind } : {}),
    });
    return {
      notes: notes.filter((n) => q.archived !== '1' || n.archived).map((n) => dto(h, n)),
      agentsMayWrite,
      remindAgents,
    };
  });

  scoped.post('/memory', async (req, reply) => {
    const h = ws(req);
    const body = parse(NoteBody, req.body);
    const note = guard(() => h.notes.add({ ...body, author: 'you' }));
    return reply.code(201).send(dto(h, note));
  });

  scoped.put<{ Params: { noteId: string } }>('/memory/:noteId', async (req) => {
    const h = ws(req);
    const patch = parse(NotePatchBody, req.body);
    const note = guard(() => h.notes.update(req.params.noteId, patch));
    return dto(h, note);
  });

  scoped.put('/memory-settings', async (req) => {
    const h = ws(req);
    const body = parse(MemorySettingsBody, req.body);
    const current = settings.read();
    const toggle = (list: string[], off: boolean | undefined) => {
      if (off === undefined) return list;
      const others = list.filter((id) => id !== h.entry.id);
      return off ? [...others, h.entry.id] : others;
    };
    const next = settings.write({
      ...current,
      memoryReadOnly: toggle(
        current.memoryReadOnly,
        body.agentsMayWrite === undefined ? undefined : !body.agentsMayWrite,
      ),
      memoryQuiet: toggle(
        current.memoryQuiet,
        body.remindAgents === undefined ? undefined : !body.remindAgents,
      ),
    });
    return {
      agentsMayWrite: !next.memoryReadOnly.includes(h.entry.id),
      remindAgents: !next.memoryQuiet.includes(h.entry.id),
    };
  });
}

/** Per-workspace permissions, kept in the global settings lists by workspace id. */
export function registerPermissionRoutes(
  app: FastifyInstance,
  ws: (req: FastifyRequest) => WorkspaceHandle,
  settings: SettingsStore,
): void {
  const read = (id: string): WorkspacePermissions => {
    const s = settings.read();
    return {
      changeFiles: s.allowEdits.includes(id),
      aiChecks: s.linkCheck.allow.includes(id),
      agentsMayWrite: !s.memoryReadOnly.includes(id),
      remindAgents: !s.memoryQuiet.includes(id),
      docComments: !s.docsOff.includes(id),
    };
  };
  app.get('/permissions', async (req) => read(ws(req).entry.id));
  app.put('/permissions', async (req) => {
    const id = ws(req).entry.id;
    const body = parse(WorkspacePermissionsBody, req.body);
    const s = settings.read();
    /** Adds or removes the workspace from a list; `member` undefined leaves it alone. */
    const set = (list: string[], member: boolean | undefined) => {
      if (member === undefined) return list;
      const others = list.filter((w) => w !== id);
      return member ? [...others, id] : others;
    };
    const not = (v: boolean | undefined) => (v === undefined ? undefined : !v);
    settings.write({
      ...s,
      allowEdits: set(s.allowEdits, body.changeFiles),
      memoryReadOnly: set(s.memoryReadOnly, not(body.agentsMayWrite)),
      memoryQuiet: set(s.memoryQuiet, not(body.remindAgents)),
      docsOff: set(s.docsOff, not(body.docComments)),
      linkCheck: { ...s.linkCheck, allow: set(s.linkCheck.allow, body.aiChecks) },
    });
    return read(id);
  });
}

function withoutScope({ scope: _scope, ...rest }: Note): Omit<Note, 'scope'> {
  return rest;
}

function guard<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof NoteNotFound) throw new NotFound(error.message);
    if (error instanceof InvalidNote) {
      throw Object.assign(new Error(error.message), { statusCode: 400 });
    }
    throw error;
  }
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    throw Object.assign(new Error(result.error.issues[0]?.message ?? 'Invalid request'), {
      statusCode: 400,
    });
  }
  return result.data;
}

/** The workspace whose folder or repositories contain `cwd`, the most specific match first. */
export function workspaceForFolder(hub: WorkspaceHub, cwd: string): WorkspaceHandle | undefined {
  // Real paths, so a short (8.3) Windows name, a symlink or a different drive-letter case still
  // matches the path the repository was added with.
  const norm = (p: string) => {
    let r = resolve(p);
    try {
      r = realpathSync.native(r);
    } catch {
      // The folder is gone; compare the path as given.
    }
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const target = norm(cwd);
  const inside = (root: string) => {
    const r = norm(root);
    return target === r || target.startsWith(r.endsWith(sep) ? r : r + sep);
  };
  let best: { handle: WorkspaceHandle; length: number } | undefined;
  for (const entry of hub.registry.list()) {
    let handle: WorkspaceHandle;
    try {
      handle = hub.get(entry.id);
    } catch {
      continue; // Missing folder.
    }
    for (const root of [entry.path, ...handle.repo.listProjects().map((p) => p.rootPath)]) {
      if (inside(root) && (!best || root.length > best.length)) {
        best = { handle, length: root.length };
      }
    }
  }
  return best?.handle;
}

/**
 * For the Claude Code plugin's hooks, opened by the MCP key: the memory brief for the folder
 * the agent works in, and whether to remind it to save memory.
 */
export function registerHookRoutes(
  app: FastifyInstance,
  hub: WorkspaceHub,
  settings: SettingsStore,
): void {
  app.get(`${API_PREFIX}/hooks/session`, async (req): Promise<HookSessionResponse> => {
    const { cwd } = parse(HookSessionQuery, req.query);
    const handle = workspaceForFolder(hub, cwd);
    if (!handle) return { workspace: null, brief: '', remind: false };
    const { entry, repo, notes } = handle;
    return {
      workspace: { id: entry.id, name: repo.getWorkspace()?.name ?? entry.name },
      brief: memoryBrief(notes, { repo, limit: 12, maxChars: 3000 }),
      remind:
        !settings.read().memoryQuiet.includes(entry.id) &&
        !settings.read().memoryReadOnly.includes(entry.id),
    };
  });
}
