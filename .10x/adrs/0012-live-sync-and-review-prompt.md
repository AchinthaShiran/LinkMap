# ADR-0012: Live updates from agents, and a review command over MCP

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** claude-code-sync
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Claude Code reaches LinkMap two ways: HTTP MCP inside the daemon, or `linkmap mcp` over stdio as a separate process that writes the same SQLite file. The open web page did not notice either kind of write until reloaded. Agents also had to discover the review workflow from tool descriptions.

## Decision

- `GraphRepository.changeMark()` combines SQLite `PRAGMA data_version` (moves on commits by other connections) and `total_changes()` (this connection's writes).
- `GET /api/v1/w/:ws/changes` streams server-sent events. The daemon polls the mark once a second per open stream, skips while a scan holds the slot, and sends `{type:'changed', external}`. The page invalidates that workspace's queries, reconnects after 3 s on loss, catches up after a reconnect, and shows "Updated by a connected agent" for outside writes.
- MCP prompt `review_links` (Claude Code: `/mcp__linkmap__review_links`) returns the pending uncertain calls with code and candidates, the steps to settle them, and the workspace's permissions.

## Alternatives Considered

| Alternative                 | Pros       | Cons                                 | Why Not                                   |
| --------------------------- | ---------- | ------------------------------------ | ----------------------------------------- |
| Event bus inside the daemon | No polling | Misses writes from the stdio process | Stdio is the common Claude Code setup     |
| Page polls every query      | Simple     | Many requests, slower to notice      | One cheap mark check per second is enough |
| fs.watch on the database    | No polling | Unreliable with WAL on Windows       | data_version is exact                     |

## Consequences

Positive: decisions, AI suggestions, rescans and edits by any process show without reload. Negative: one timer per open page. Risk: source files Claude Code edits with its own tools are not re-indexed until the next scan.
