# Architect — workspaces-ux

- New package `@linkmap/workspaces`: `WorkspaceRegistry` (JSON file, atomic write), `openWorkspaceRepo`, plugin/detector composition root (moved from CLI). Depends on graph-store, indexer, plugins.
- Daemon: `WorkspaceHub` = registry + lazily opened `{repo, indexer}` per id; per-workspace scan lock. Guard unchanged.
- FastAPI plugin follows the Express pattern: per-file `fastapi` props (routers, mounts, imports), linker composes full paths.
- Failure modes: missing folder -> 404 `workspace_missing` with a message; corrupt registry -> start with empty list and back up the bad file.
