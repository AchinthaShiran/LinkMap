# DBA — workspaces-ux

- Migration 3: ignored_host(host TEXT PRIMARY KEY, ignored_at TEXT NOT NULL). Additive and safe for existing DBs.
- Separation is physical: one workspace.db per workspace, so no query can mix systems.
- stats(): crossProject joins edge to node twice by primary key; cheap at current sizes.
- Registry JSON is written atomically (tmp + rename); a corrupt file is kept as .broken-<ts>.
