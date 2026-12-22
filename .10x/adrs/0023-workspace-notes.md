# ADR-0023: Workspace notes as shared memory for agents

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** workspace-notes
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

An agent's context ends with its session, so each session rediscovers what earlier ones learned. The user wants LinkMap to keep that knowledge per workspace, shared between agents and projects, and searchable by graph, vectors or both. Notes stay per workspace for now; sharing across workspaces comes later and must not need a redesign.

## Decision

- A new package, `@linkmap/memory`, holds the `NoteStore` interface, `SqliteNoteStore`, `HashEmbedder` and `NoteSearch`.
- **Storage:** one SQLite file per workspace, `.linkmap/notes.db`, separate from `workspace.db` so rescans never touch notes. Each note has a kind, title, body, tags, author, pin and archive flags, and anchors: graph node ids plus a label for when a node disappears. Forgetting archives a note; nothing is deleted.
- **Hybrid search:**
  - FTS5 with bm25 and the porter tokenizer; identifiers are also indexed split into words;
  - cosine similarity over stored vectors;
  - a graph boost for notes anchored on the given nodes or within two hops of them.

  The lists are merged with reciprocal rank fusion, so their scores need no calibration.
- **Embedder:** the `Embedder` interface. The default is a local feature-hashing embedder (words, word pairs, character trigrams) with no network and no key. Vectors are stored per embedder id, so a model-backed embedder can be added without mixing vectors.
- **Extensibility:** `NoteScope` is a tagged union (today only `workspace`). `NoteSearch` takes any list of stores, so shared notes become a new scope and store searched together with the workspace's own.
- **Agents:**
  - MCP tools: `remember`, `recall`, `context_for`, `update_note`, `forget`;
  - results capped at about 6,000 characters with 700-character excerpts;
  - a staleness line when an anchored node is gone or its file changed after the note;
  - a per-workspace switch that makes notes read-only for agents (`notesReadOnly`; writable by default);
  - a plugin skill, `workspace-notes`.
- **Safety:** secret-like text is redacted before storage. The same redaction now runs on audit text, since tool arguments carry note bodies.

## Alternatives Considered

| Alternative                                   | Pros                   | Cons                                                    | Why Not                                                                            |
| --------------------------------------------- | ---------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Vector database (sqlite-vec, LanceDB, Chroma) | Fast ANN at scale      | Native dependency or service; harder install            | A workspace holds hundreds to thousands of notes; a linear scan takes milliseconds |
| Provider embeddings only                      | Better semantic recall | Needs a key and network; Anthropic has no embedding API | Kept possible through `Embedder`; local default works offline                      |
| Notes as nodes in `workspace.db`              | One store              | Rescans and graph rebuilds would put notes at risk      | Separate file is safer; anchors give the graph link                                |
| Markdown files committed to the repo          | Shared through git     | Merge noise, no search index, secrets risk in history   | Can be added later as another `NoteStore`                                          |

## Consequences

### Positive

- Agents start with earlier knowledge, and notes travel with the code they describe.
- Works offline, with no new dependency (node:sqlite ships FTS5).

### Negative

- The hash embedder knows spelling and shared words, not synonyms.
- Linear vector scan; revisit beyond roughly 50k notes per scope.

### Risks

- Agents may save noise. The skill says what to save and what not to, the user can forget notes, and writes can be switched off.
- Stale notes may mislead. They are flagged, and results tell agents to check them against the code.

## Dependencies

- ADR-0006 (workspaces), ADR-0021 (live map: rescans keep anchors current), ADR-0022 (MCP sessions).
- Future: a shared scope, provider embedders, and notes in the repository.
