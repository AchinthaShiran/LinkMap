# Workspace notes (2026-12-22)

Built per ADR-0023.

- `packages/memory`: types, `SqliteNoteStore` (notes, `notes_fts`, `note_vectors`), `HashEmbedder` (512 dims), `NoteSearch` (RRF + graph boost), `anchorStates` and `staleness`, `redactSecrets`.
- Daemon:
  - `WorkspaceHandle.notes`, opened with the workspace and closed on release;
  - `memory-routes.ts`: GET/POST `/w/:ws/notes`, PUT `/w/:ws/notes/:noteId`, PUT `/w/:ws/memory-settings`;
  - `hubSource` exposes `notes` and `memoryWritable`, so stdio and HTTP MCP both get them.
- MCP: `tools-memory.ts`, registered only when the source has notes.
- Web: `MemoryView` (search, kind filter, forgotten, new, edit, pin, forget and restore, linked code opens on the map, agent write switch); `?view=notes&note=<id>` scrolls to a note.
- Plugin 0.2.0: `workspace-memory` skill; the `linkmap` skill mentions the note tools.
- Fixed on the way: the audit hook read the workspace from `params.id`, but workspace routes use `:ws`.
- Tech debt: no provider embedder yet; no UI to add anchors by hand (agents add them with `about`).
