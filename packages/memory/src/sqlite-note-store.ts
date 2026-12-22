import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cosine } from './embed.js';
import { redactSecrets } from './redact.js';
import {
  NOTE_KINDS,
  type Note,
  type NoteFilter,
  type NoteInput,
  type NoteKind,
  type NotePatch,
  type NoteScope,
  type NoteStore,
  type RankedId,
} from './types.js';

export const MAX_TITLE = 200;
export const MAX_BODY = 8000;
export const MAX_TAGS = 12;
export const MAX_ANCHORS = 20;

interface Row {
  id: string;
  kind: string;
  title: string;
  body: string;
  tags: string;
  anchors: string;
  author: string;
  created_at: string;
  updated_at: string;
  pinned: number;
  archived: number;
}

/** Notes of one scope in their own SQLite file, so rescans and graph rebuilds never touch them. */
export class SqliteNoteStore implements NoteStore {
  private readonly db: DatabaseSync;

  constructor(
    file: string,
    readonly scope: NoteScope,
  ) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        anchors TEXT NOT NULL DEFAULT '[]',
        author TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS notes_updated ON notes(updated_at);
      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        note_id UNINDEXED, title, body, tags, tokenize = 'porter unicode61'
      );
      CREATE TABLE IF NOT EXISTS note_vectors (
        note_id TEXT NOT NULL,
        embedder TEXT NOT NULL,
        vector BLOB NOT NULL,
        PRIMARY KEY (note_id, embedder)
      );
    `);
  }

  add(input: NoteInput): Note {
    const now = new Date().toISOString();
    const note: Note = clean({
      id: randomUUID(),
      scope: this.scope,
      kind: input.kind,
      title: input.title,
      body: input.body,
      tags: input.tags ?? [],
      anchors: input.anchors ?? [],
      author: input.author,
      createdAt: now,
      updatedAt: now,
      pinned: input.pinned ?? false,
      archived: false,
    });
    this.db
      .prepare(
        `INSERT INTO notes (id, kind, title, body, tags, anchors, author, created_at, updated_at, pinned, archived)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(
        note.id,
        note.kind,
        note.title,
        note.body,
        JSON.stringify(note.tags),
        JSON.stringify(note.anchors),
        note.author,
        note.createdAt,
        note.updatedAt,
        note.pinned ? 1 : 0,
      );
    this.index(note);
    return note;
  }

  update(id: string, patch: NotePatch): Note {
    const current = this.get(id);
    if (!current) throw new NoteNotFound(`No note with id ${id}`);
    const textChanged =
      (patch.title !== undefined && patch.title !== current.title) ||
      (patch.body !== undefined && patch.body !== current.body) ||
      (patch.tags !== undefined && patch.tags.join() !== current.tags.join());
    const next = clean({ ...current, ...patch, updatedAt: new Date().toISOString() });
    this.db
      .prepare(
        `UPDATE notes SET kind = ?, title = ?, body = ?, tags = ?, anchors = ?, updated_at = ?,
           pinned = ?, archived = ? WHERE id = ?`,
      )
      .run(
        next.kind,
        next.title,
        next.body,
        JSON.stringify(next.tags),
        JSON.stringify(next.anchors),
        next.updatedAt,
        next.pinned ? 1 : 0,
        next.archived ? 1 : 0,
        id,
      );
    if (textChanged) {
      this.index(next);
      this.db.prepare('DELETE FROM note_vectors WHERE note_id = ?').run(id);
    }
    return next;
  }

  get(id: string): Note | undefined {
    const row = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as Row | undefined;
    return row ? this.toNote(row) : undefined;
  }

  list(filter: NoteFilter = {}): Note[] {
    const where: string[] = [];
    const args: string[] = [];
    if (!filter.includeArchived) where.push('archived = 0');
    if (filter.kind) {
      where.push('kind = ?');
      args.push(filter.kind);
    }
    const rows = this.db
      .prepare(
        `SELECT * FROM notes ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY pinned DESC, updated_at DESC`,
      )
      .all(...args) as unknown as Row[];
    const notes = rows.map((r) => this.toNote(r));
    const tagged = filter.tag ? notes.filter((n) => n.tags.includes(filter.tag ?? '')) : notes;
    return tagged.slice(0, filter.limit ?? 500);
  }

  keywordSearch(query: string, limit: number): RankedId[] {
    const match = ftsQuery(query);
    if (!match) return [];
    const rows = this.db
      .prepare(
        `SELECT f.note_id AS id, bm25(notes_fts, 0, 4, 1, 2) AS rank
         FROM notes_fts f JOIN notes n ON n.id = f.note_id
         WHERE notes_fts MATCH ? AND n.archived = 0
         ORDER BY rank LIMIT ?`,
      )
      .all(match, limit) as { id: string; rank: number }[];
    return rows.map((r) => ({ id: r.id, score: -r.rank }));
  }

  vectorSearch(vector: Float32Array, embedderId: string, limit: number): RankedId[] {
    const rows = this.db
      .prepare(
        `SELECT v.note_id AS id, v.vector AS vector FROM note_vectors v
         JOIN notes n ON n.id = v.note_id WHERE v.embedder = ? AND n.archived = 0`,
      )
      .all(embedderId) as { id: string; vector: Uint8Array }[];
    return rows
      .map((r) => ({ id: r.id, score: cosine(vector, toVector(r.vector)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  needsEmbedding(embedderId: string, limit: number): Note[] {
    const rows = this.db
      .prepare(
        `SELECT n.* FROM notes n LEFT JOIN note_vectors v ON v.note_id = n.id AND v.embedder = ?
         WHERE v.note_id IS NULL AND n.archived = 0 LIMIT ?`,
      )
      .all(embedderId, limit) as unknown as Row[];
    return rows.map((r) => this.toNote(r));
  }

  saveEmbedding(id: string, embedderId: string, vector: Float32Array): void {
    this.db
      .prepare('INSERT OR REPLACE INTO note_vectors (note_id, embedder, vector) VALUES (?, ?, ?)')
      .run(id, embedderId, new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength));
  }

  close(): void {
    this.db.close();
  }

  private index(note: Note): void {
    this.db.prepare('DELETE FROM notes_fts WHERE note_id = ?').run(note.id);
    this.db
      .prepare('INSERT INTO notes_fts (note_id, title, body, tags) VALUES (?, ?, ?, ?)')
      .run(note.id, splitIdentifiers(note.title), splitIdentifiers(note.body), note.tags.join(' '));
  }

  private toNote(r: Row): Note {
    return {
      id: r.id,
      scope: this.scope,
      kind: r.kind as NoteKind,
      title: r.title,
      body: r.body,
      tags: JSON.parse(r.tags),
      anchors: JSON.parse(r.anchors),
      author: r.author,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      pinned: r.pinned === 1,
      archived: r.archived === 1,
    };
  }
}

export class NoteNotFound extends Error {}
export class InvalidNote extends Error {}

/** Validates and trims a note, and strips anything that looks like a secret. */
function clean(note: Note): Note {
  if (!(NOTE_KINDS as readonly string[]).includes(note.kind)) {
    throw new InvalidNote(`Kind must be one of: ${NOTE_KINDS.join(', ')}.`);
  }
  const title = redactSecrets(note.title.trim()).slice(0, MAX_TITLE);
  const body = redactSecrets(note.body.trim());
  if (!title) throw new InvalidNote('A note needs a title.');
  if (body.length > MAX_BODY) {
    throw new InvalidNote(`Keep notes under ${MAX_BODY} characters; split long ones.`);
  }
  const tags = [...new Set(note.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(
    0,
    MAX_TAGS,
  );
  const seen = new Set<string>();
  const anchors = note.anchors
    .filter((a) => a.nodeId && !seen.has(a.nodeId) && seen.add(a.nodeId))
    .slice(0, MAX_ANCHORS);
  return { ...note, title, body, tags, anchors };
}

/** Adds the parts of identifiers, so "OrderController" is also found by "order controller". */
function splitIdentifiers(text: string): string {
  const parts = text.match(/[A-Za-z][a-z0-9]*[A-Z][A-Za-z0-9]*/g) ?? [];
  const extra = parts.map((p) => p.replace(/([a-z0-9])([A-Z])/g, '$1 $2'));
  return extra.length ? `${text}\n${extra.join(' ')}` : text;
}

/** A safe FTS5 query: each word quoted, any word may match (bm25 ranks notes with more first). */
function ftsQuery(query: string): string {
  const terms = query
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((t) => t.length > 1)
    .slice(0, 24);
  return terms.map((t) => `"${t.replace(/"/g, '')}"`).join(' OR ');
}

function toVector(bytes: Uint8Array): Float32Array {
  const copy = new Uint8Array(bytes);
  return new Float32Array(copy.buffer);
}
