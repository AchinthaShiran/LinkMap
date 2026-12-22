# SDE — workspaces-ux

Built (branch feat/workspaces):

- packages/workspaces: registry at ~/.linkmap/workspaces.json (LINKMAP_HOME overrides), managed workspaces under ~/.linkmap/workspaces/<slug>, one SQLite DB per workspace (ADR-0006).
- Daemon: WorkspaceHub opens workspaces lazily; global routes /api/v1/workspaces and /folders; per-workspace routes under /api/v1/w/:ws; per-workspace scan lock.
- CLI: `linkmap serve` serves every registered workspace; `linkmap workspaces` lists them; init/open register automatically.
- FastAPI: plugin-lang-python, plugin-fw-fastapi, router prefix composition in the linker.
- Linker: HTTP wrapper functions (`via`), ignored external hosts, endpoint suggestions, max 5 candidates, test files skipped.
- Web: home page, workspace switcher, folder picker, review tabs with suggestions and "ignore host", impact "Copy as Markdown", map fixes (re-fit on resize, readable labels).
- GraphStats.crossProject: home shows links between repositories only.

Deviations: none from the spec. Tech debt: the elkjs bundle triggers a harmless CSP eval report in the console; the layout still works.
