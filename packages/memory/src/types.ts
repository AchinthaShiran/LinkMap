/**
 * Notes are what agents (and people) learn while working in a workspace: decisions, conventions,
 * gotchas, summaries. They are kept so the next session, or another agent, can reuse them
 * instead of rediscovering them.
 */

export const NOTE_KINDS = ['decision', 'convention', 'gotcha', 'summary', 'task', 'fact'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/**
 * Where a note lives. Today every note belongs to one workspace; a shared scope (for notes
 * reused across workspaces) is a new kind here plus a store that serves it.
 */
export type NoteScope = { kind: 'workspace'; id: string };

/** A link from a note to something on the map, so the note travels with that code. */
export interface NoteAnchor {
  /** Graph node id. */
  nodeId: string;
  /** What the node was called when the anchor was made; kept for when the node disappears. */
  label?: string;
}

export interface Note {
  id: string;
  scope: NoteScope;
  kind: NoteKind;
  title: string;
  body: string;
  tags: string[];
  anchors: NoteAnchor[];
  /** Who wrote it: an agent's client name or "you" for the web app. */
  author: string;
  createdAt: string;
  updatedAt: string;
  /** Pinned notes are always offered first. */
  pinned: boolean;
  /** Forgotten notes are hidden but can be restored. */
  archived: boolean;
}

export interface NoteInput {
  kind: NoteKind;
  title: string;
  body: string;
  tags?: string[];
  anchors?: NoteAnchor[];
  author: string;
  pinned?: boolean;
}

export type NotePatch = Partial<
  Pick<Note, 'kind' | 'title' | 'body' | 'tags' | 'anchors' | 'pinned' | 'archived'>
>;

export interface NoteFilter {
  kind?: NoteKind;
  tag?: string;
  includeArchived?: boolean;
  limit?: number;
}

/** A ranked list entry from one store: note id and its rank-ordered score. */
export interface RankedId {
  id: string;
  score: number;
}

/**
 * Turns text into a vector. LinkMap ships a local one (no network, no key); a provider-backed
 * embedder can replace it. Stored vectors remember the embedder `id`, so switching embedders
 * re-embeds instead of comparing vectors from different models.
 */
export interface Embedder {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<Float32Array[]> | Float32Array[];
}

/**
 * Storage for the notes of one scope. Search is split into its parts (keyword, vector) so a
 * searcher can combine several stores, e.g. a workspace's own notes and shared ones.
 */
export interface NoteStore {
  readonly scope: NoteScope;
  add(input: NoteInput): Note;
  update(id: string, patch: NotePatch): Note;
  get(id: string): Note | undefined;
  list(filter?: NoteFilter): Note[];
  /** Full-text matches, best first. */
  keywordSearch(query: string, limit: number): RankedId[];
  /** Nearest notes by cosine similarity, best first. */
  vectorSearch(vector: Float32Array, embedderId: string, limit: number): RankedId[];
  /** Notes that have no vector for this embedder yet. */
  needsEmbedding(embedderId: string, limit: number): Note[];
  saveEmbedding(id: string, embedderId: string, vector: Float32Array): void;
  close(): void;
}
