# Status

**Feature:** ui-revamp (merged 2026-12-22); before it claude-code-sync, console-sign-in, ai-link-check
**Phase:** Delivery Complete — ui-revamp

workspaces-ux: tasks 1-8 done. Tests: 127 passing. Packaged CLI smoke test passing.
Golden benchmarks: shop 6/6, chat 6/6, android 10/10, 0 extra. SkillUp acceptance: 15/15 detected.

Open: Spring Boot timing defaulted to after the Express slice.
Environment: C: full; Claude config on D:\.claude (active); pnpm store on D:.

assistant-mcp: MCP server (stdio, HTTP), Ask chat, settings with saved keys, providers Claude API, Vertex, Gemini (Vertex), Ollama; HTTP methods from arguments. Tests: 155 passing. Smoke passing.

ai-link-check: on-demand AI checks of uncertain links with per-run and monthly token budgets, Claude Code review over MCP, Console sign-in. Tests: 162 passing. Smoke passing.

claude-code-sync: live page updates from any process, review_links MCP command. Tests: 167 passing. Smoke passing.

ui-revamp: new shell, light/dark, command menu, review queue, trace, first-run guide, guided AI settings. Tests: 168 passing. Smoke passing.

## graph-view (2026-12-22)

Done: Graph (force) layout, hover tracing, toolbar filters, depth, layout memory, ?focus/?layout deep links, MCP guide on the AI and agents page. ADR-0014. 168 tests, typecheck, smoke pass. Merged to main.

## review-context (2026-12-22)

Outside services view (/external), repository tags in review, settings tabs, review code box fix. ADR-0015. 171 tests, typecheck, smoke pass.

## pro-ui (2026-12-22)

Outside services on the map, home and sidebar redesign, plain-language Claude Code request. ADR-0016. 171 tests, typecheck, smoke pass.

## graph-drag + loaders (2026-12-22)

Graph layout drags through a live d3 simulation (LiveGraph): neighbours follow, dropped items stay pinned, "Release pinned items" resets. Fixed the refit-on-every-move bug. Names under bubbles. Shared Loading/Spinner used for map layout, expand, panels, settings, scan, folder preview. Drag not automated (no browser driver). 171 tests pass.

## ide-approvals (2026-12-22)

MCP replies carry text diagrams (trace, get_node, impact, links_between) and open-in-LinkMap links (daemon.json, owner-only). edit_file/create_file/decide_link ask in the client via MCP elicitation; declined stops, unanswered or unsupported waits in the new Approvals view. ADR-0017. 176 tests, typecheck, smoke pass; end-to-end checked with a stdio MCP client against a demo home.

- pick-unmatched: agents can pick endpoints for calls with no candidates (MCP). Done.
- agent-likely: MCP uncertain_links also offers Likely (one-match, unconfirmed) links for the agent to check. Done.
- back-nav: Back button + browser back return to the previous map/view/panel. Done.
- mcp-http: agents connect over HTTP with a lasting MCP key (ADR-0018); review request names likely/unmatched/outside calls; agent-neutral labels. Done.
- login-audit: owner sign-in (30-day cookie, no token link) and audit trail page (ADR-0019). Done.
- claude-plugin: repo is a Claude Code marketplace; plugin/ bridges to the running LinkMap (ADR-0020). Done.
- live-map: repositories are watched; incremental rescan on change (ADR-0021). Done.
- audit-retention: retention (default 90 days), CSV/JSON export; escalating per-source sign-in pauses. Done.
- mcp-sessions: HTTP MCP sessions; approvals asked in the agent's chat, also via the plugin (ADR-0022). Done.
- 2026-12-22 — Web tests: Vitest + jsdom + Testing Library for back navigation, sign-in and the copied review request; found and fixed an off-by-one in browser Back (skipped a level). Back-trail extracted to apps/web/src/trail.ts.
- 2026-12-22 — Lint clean: five more-specific CSS rules moved after the unrelated rules Biome compared them with (no style change); linker non-null assertion replaced.
- 2026-12-22 — Split the four largest files (MCP server, daemon server, App, AssistantSettings) with no behaviour change; see decisions/sde/split-large-files.md.
- 2026-12-22 — Workspace notes (ADR-0023): shared agent memory per workspace with hybrid search (FTS5 + local vectors + graph), MCP tools, Notes page and plugin skill; built to add cross-workspace sharing later.

## connections-memory (2026-12-22)

Notes renamed to memory with session brief, plugin hooks, Copilot setup. Databases, queues and
other connections from config files; APIs not in the workspace with folder suggestions; MCP
`outside_services`. ADR-0024.

## settings-ux (2026-12-22)

AI and agents: section list with live status, client picker for agents, one sticky save bar with
Discard and an unsaved-changes warning, duplicate credential forms removed. Per-workspace
permissions (file changes, AI checks, memory saving, reminder) moved to a Workspace settings view
backed by GET/PUT /w/:id/permissions. 230 tests.

## docstrings (2026-12-22)

Doc comments and docstrings kept as node metadata (props.doc), searchable, shown in the node
panel and MCP get_node; per-workspace switch, on by default. ADR-0025. 241 tests.
