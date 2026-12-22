# SDE: connections-memory

## Memory (commit 0c22bdb)

Notes renamed to memory (UI, routes, MCP, skill, memory.db with one-time adoption of notes.db).
`memoryBrief`, MCP `memory_brief` tool, `linkmap://memory/{workspace}` resource, `load_memory`
prompt. Claude Code plugin 0.3.0 hooks: SessionStart injects the brief; Stop reminds once per
session after edits. GET /api/v1/hooks/session opens to the MCP key. Copilot config and
instructions snippet in settings. Per-workspace "remind agents" toggle (memoryQuiet).

## Connections (ADR-0024)

catalogue.ts, connections.ts, unknown-apis.ts; external.ts uses them and scans config files.
Contract: ServiceCategory, ServiceSuggestion, ExternalService.category/suggestions, how 'config'.
Web: Services page grouped by category with suggestions and "Add to workspace"; map colours.
MCP: `outside_services` via optional WorkspaceSource.services.

## Deviations / debt

- Connections are computed per request (cached by change mark), not stored in the graph.
- Vitest web project now inlines all deps (`deps.inline: true`) to keep one React copy.
