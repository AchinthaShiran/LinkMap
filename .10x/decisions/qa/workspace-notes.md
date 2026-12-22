# Workspace notes: QA (2026-12-22)

- `packages/memory/test/memory.test.ts`: store CRUD, validation, secret stripping, identifier search, FTS injection-safe query, embedder similarity, hybrid search (words, vectors, linked code, archived excluded), and search across several stores.
- `packages/mcp-server/test/notes.test.ts`: tools offered only with a store; remember → recall (words and code) → context_for → update → forget; refusal when read-only.
- `apps/daemon/test/server.test.ts`: REST write, search, archive, restore, 404 and 400, agent write switch.
- `apps/daemon/test/audit.test.ts`: redaction inside free text.
- Not covered: MemoryView has no component test, and the page was not checked visually in a browser.
