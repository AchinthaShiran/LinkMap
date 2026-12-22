import {
  NoteBody,
  type NoteDto,
  NotePatchBody,
  NotesQuery,
  type NotesResponse,
  NotesSettingsBody,
} from '@linkmap/api-contract';
import type { SettingsStore } from '@linkmap/assistant';
import {
  anchorStates,
  InvalidNote,
  type Note,
  NoteNotFound,
  NoteSearch,
  type SearchHit,
  staleness,
} from '@linkmap/memory';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { NotFound } from './errors.js';
import type { WorkspaceHandle } from './hub.js';

/** Notes for the web app: browse, search, write, restore; and whether agents may write. */
export function registerNoteRoutes(
  scoped: FastifyInstance,
  ws: (req: FastifyRequest) => WorkspaceHandle,
  settings: SettingsStore,
): void {
  const mayWrite = (id: string) => !settings.read().notesReadOnly.includes(id);
  const dto = (h: WorkspaceHandle, note: Note, why?: string[]): NoteDto => {
    const stale = staleness(anchorStates(note, h.repo));
    return { ...withoutScope(note), ...(stale ? { stale } : {}), ...(why ? { why } : {}) };
  };

  scoped.get('/notes', async (req): Promise<NotesResponse> => {
    const h = ws(req);
    const q = parse(NotesQuery, req.query);
    const agentsMayWrite = mayWrite(h.entry.id);
    if (q.q?.trim()) {
      const hits: SearchHit[] = await new NoteSearch([h.notes]).search({
        query: q.q,
        limit: 50,
        ...(q.kind ? { kind: q.kind } : {}),
      });
      return { notes: hits.map((x) => dto(h, x.note, x.why)), agentsMayWrite };
    }
    const notes = h.notes.list({
      includeArchived: q.archived === '1',
      ...(q.kind ? { kind: q.kind } : {}),
    });
    return {
      notes: notes.filter((n) => q.archived !== '1' || n.archived).map((n) => dto(h, n)),
      agentsMayWrite,
    };
  });

  scoped.post('/notes', async (req, reply) => {
    const h = ws(req);
    const body = parse(NoteBody, req.body);
    const note = guard(() => h.notes.add({ ...body, author: 'you' }));
    return reply.code(201).send(dto(h, note));
  });

  scoped.put<{ Params: { noteId: string } }>('/notes/:noteId', async (req) => {
    const h = ws(req);
    const patch = parse(NotePatchBody, req.body);
    const note = guard(() => h.notes.update(req.params.noteId, patch));
    return dto(h, note);
  });

  scoped.put('/notes-settings', async (req) => {
    const h = ws(req);
    const { agentsMayWrite } = parse(NotesSettingsBody, req.body);
    const current = settings.read();
    const others = current.notesReadOnly.filter((id) => id !== h.entry.id);
    settings.write({
      ...current,
      notesReadOnly: agentsMayWrite ? others : [...others, h.entry.id],
    });
    return { agentsMayWrite };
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
