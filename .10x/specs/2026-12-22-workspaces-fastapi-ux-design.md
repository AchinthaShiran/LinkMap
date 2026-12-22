# Design: separate workspaces, FastAPI support, UX improvements

**Date:** 2026-12-22 · **Status:** Approved by user · **Feature slug:** workspaces-ux
**Research:** 2026-12-22-ux-persona-review.md

## 1. Workspaces

- A workspace = a folder containing `.linkmap/workspace.db` (unchanged format). Links are computed per database, so they cannot cross workspaces.
- Registry: `<LINKMAP_HOME>/workspaces.json` (default `~/.linkmap`; `LINKMAP_HOME` overrides, used by tests). Entries: `{ id, name, path, createdAt }`. `id` is a hash of the resolved path.
- `linkmap init` registers the new workspace. Opening any existing workspace through the CLI registers it if missing (so pre-existing workspaces appear without extra steps).
- Workspaces created in the UI live in `<LINKMAP_HOME>/workspaces/<slug>/`.
- Removing a workspace from the UI removes it from the registry only; managed workspaces (under LINKMAP_HOME) also delete their folder. Repos are never touched.
- `linkmap workspaces` lists registered workspaces; a missing folder is shown as missing.
- `linkmap serve` serves every registered workspace. API: `GET/POST /api/v1/workspaces`, `DELETE /api/v1/workspaces/:ws`, and all existing routes move under `/api/v1/w/:ws/...`. Databases open lazily and stay open while the daemon runs.
- New shared package `@linkmap/workspaces`: registry + composition root (plugins, detectors, indexer factory) used by CLI and daemon.

## 2. FastAPI extractor (`plugins/fw-fastapi`)

- Python grammar from tree-sitter-wasms; `.py` files.
- Detector: `fastapi` in requirements*.txt or pyproject.toml -> `fastapi-service`.
- Endpoints: decorated functions `@<obj>.<method>("/path")` for get/post/put/patch/delete/head/options/api_route. The decorated function is the handler (endpoint `calls` handler).
- Routers: `x = APIRouter(prefix="/p")`; mounts `app.include_router(x, prefix="/q")`, including routers imported from other modules (`from app.routes import chat` -> `chat.router`). Full path = mount prefixes + router prefix + route path. Composed by the linker like Express mounts.
- Python declarations (functions, classes, methods) are declared so handlers appear as nodes.
- Path params `{id}` already normalise to wildcards (ADR-0004).

## 3. UI/UX (frontend-design)

- Home screen: workspace cards (repos, links found, links to check, last scan), "New workspace", first-run guide when empty.
- Header: workspace switcher; "Scanned N min ago" instead of internal counts.
- Add repository: folder picker (daemon lists directories, token-protected) with detection preview; explanation of supported frameworks; "no framework detected" explained.
- Scan: running state, then summary (new links, to check, syntax errors).
- Map: fit to content, minimum 12px labels, sidebar repo click shows its endpoints, unconnected repos labelled, plural fixed.
- Links to check: tabs Unmatched / Unsure; grouped by host; "Choose endpoint" with suggestions; "Ignore all calls to <host>".
- Impact: grouped by repository; "Copy as Markdown".
- Sidebar: navigation above repositories.

## Out of scope

Accounts, sharing, manual graph editing, languages beyond Python/FastAPI.

## Acceptance

- Tests for registry, daemon multi-workspace routing and isolation, FastAPI extractor and linking, new API endpoints.
- New fixture `fixtures/chat` (React + FastAPI) in the golden benchmark.
- Read-only scan of the user's SkillUp repos: frontend calls to `/api/v1/...` match FastAPI endpoints.
- Screenshots of every new screen checked; lint, typecheck, tests, smoke test green.
