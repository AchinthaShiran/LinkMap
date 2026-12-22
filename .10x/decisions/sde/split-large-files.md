# Split large files (2026-12-22)

Behaviour unchanged; every move was checked by lint, both typechecks and the full suite.

- `packages/mcp-server/src/server.ts` (840 → ~120 lines): builds the server and a `ToolContext`
  (`context.ts`), then registers three groups: `tools-map.ts` (read-only map tools),
  `tools-files.ts` (read/search/edit files), `tools-review.ts` (uncertain links, `review_links`
  prompt). Text helpers live in `describe.ts`. New tools go in the matching group.
- `apps/daemon/src/server.ts` (646 → 418): routes stay; folder listing moved to `folders.ts`,
  graph views and the review list to `views.ts`, `NotFound`/`Conflict` to `errors.ts`.
- `apps/web/src/App.tsx` (716 → 518): `ScanStatus`, `ProjectPanel`, `Legend`, `Unavailable`,
  `Frame` are now components; back navigation is `trail.ts`. `WorkspacePage` is still one large
  component: splitting it means restructuring its state, left for when it next changes.
- `AssistantSettings.tsx` (646 → 364): `ClaudeCodeSetup`, `Credentials` (+ console sign-in) and
  `SettingsFields` (`Snippet`, `NumberField`) moved out.

Test setup: Vitest inlines React, react-dom and Testing Library so one React instance serves
both; a run once failed with a null hook dispatcher (two instances) without that.
