import { HashEmbedder } from './embed.js';
import type { Embedder, Note, NoteKind, NoteStore } from './types.js';

/** Reciprocal rank fusion constant: higher flattens the difference between ranks. */
const RRF_K = 60;
const CANDIDATES = 50;
/** Below this cosine similarity a vector match is noise. */
const MIN_SIMILARITY = 0.15;
/** Extra score for a note anchored on a node the caller is working on, by graph distance. */
const ANCHOR_BOOST = [0.03, 0.015, 0.008];
const PINNED_BOOST = 0.004;

export interface SearchOptions {
  /** What the agent is looking for. May be empty when `near` is given. */
  query: string;
  limit?: number;
  kind?: NoteKind;
  /**
   * Graph nodes the caller is working on, with their distance (0 = the node itself). Notes
   * anchored on or near them rank higher, and are included even without a text match.
   */
  near?: ReadonlyMap<string, number>;
}

export interface SearchHit {
  note: Note;
  score: number;
  /** Why it matched, for the agent and the UI: "words", "meaning", "linked code", "pinned". */
  why: string[];
}

/**
 * Hybrid search over one or more note stores: full-text (exact names and words), vectors
 * (similar wording), and the code graph (notes about the code at hand). The lists are merged
 * with reciprocal rank fusion, which needs no score calibration between them.
 *
 * Several stores can be searched together; that is how notes shared across workspaces will
 * join a workspace's own notes.
 */
export class NoteSearch {
  constructor(
    private readonly stores: readonly NoteStore[],
    private readonly embedder: Embedder = new HashEmbedder(),
  ) {}

  /** Embeds notes that have no vector yet for the current embedder. */
  async refreshEmbeddings(batch = 200): Promise<void> {
    for (const store of this.stores) {
      for (;;) {
        const missing = store.needsEmbedding(this.embedder.id, batch);
        if (missing.length === 0) break;
        const vectors = await this.embedder.embed(missing.map(textOf));
        missing.forEach((n, i) => {
          const v = vectors[i];
          if (v) store.saveEmbedding(n.id, this.embedder.id, v);
        });
        if (missing.length < batch) break;
      }
    }
  }

  async search(options: SearchOptions): Promise<SearchHit[]> {
    const limit = options.limit ?? 8;
    const query = options.query.trim();
    await this.refreshEmbeddings();
    const [queryVector] = query ? await this.embedder.embed([query]) : [];

    const hits = new Map<string, SearchHit>();
    const hit = (store: NoteStore, id: string): SearchHit | undefined => {
      const key = `${store.scope.kind}:${store.scope.id}:${id}`;
      let h = hits.get(key);
      if (!h) {
        const note = store.get(id);
        if (!note || note.archived) return undefined;
        h = { note, score: 0, why: [] };
        hits.set(key, h);
      }
      return h;
    };
    const because = (h: SearchHit, reason: string, score: number) => {
      h.score += score;
      if (!h.why.includes(reason)) h.why.push(reason);
    };

    for (const store of this.stores) {
      if (query) {
        store.keywordSearch(query, CANDIDATES).forEach((r, rank) => {
          const h = hit(store, r.id);
          if (h) because(h, 'words', 1 / (RRF_K + rank + 1));
        });
      }
      if (queryVector) {
        store
          .vectorSearch(queryVector, this.embedder.id, CANDIDATES)
          .filter((r) => r.score >= MIN_SIMILARITY)
          .forEach((r, rank) => {
            const h = hit(store, r.id);
            if (h) because(h, 'meaning', 1 / (RRF_K + rank + 1));
          });
      }
      if (options.near?.size) {
        for (const note of store.list()) {
          const distance = Math.min(
            ...note.anchors.map((a) => options.near?.get(a.nodeId) ?? Number.POSITIVE_INFINITY),
          );
          const boost = ANCHOR_BOOST[distance];
          if (boost === undefined) continue;
          const h = hit(store, note.id);
          if (h) because(h, 'linked code', boost);
        }
      }
    }

    // Pinned notes always come along when nothing else was asked, and rank a little higher.
    if (!query && !options.near?.size) {
      for (const store of this.stores) {
        for (const note of store.list({ limit })) {
          const h = hit(store, note.id);
          if (h) because(h, note.pinned ? 'pinned' : 'recent', note.pinned ? PINNED_BOOST : 0);
        }
      }
    }
    for (const h of hits.values()) if (h.note.pinned) because(h, 'pinned', PINNED_BOOST);

    return [...hits.values()]
      .filter((h) => !options.kind || h.note.kind === options.kind)
      .sort((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt))
      .slice(0, limit);
  }
}

/** The text a note is embedded and matched by. */
export function textOf(note: Pick<Note, 'title' | 'body' | 'tags' | 'anchors'>): string {
  return [
    note.title,
    note.tags.join(' '),
    note.anchors.map((a) => a.label ?? '').join(' '),
    note.body,
  ].join('\n');
}
