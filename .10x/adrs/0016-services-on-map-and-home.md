# ADR-0016: Outside services on the map; home and sidebar redesign

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** pro-ui

## Context

Users want outside services (Vertex AI, analytics and so on) on the map, a clearer home page and sidebar, and the "Review in Claude Code" copy to work in Claude Code's VS Code chat, which does not list MCP prompts as slash commands.

## Decision

- `GET /graph` passes its view through `withServices` (apps/daemon/src/external.ts): each outside service becomes an `external_service` node (`service:<id>`), joined by an `http_calls` edge from the calling node when it is on the map, else from a node in the same file, else from its repository.
- The web map draws these nodes dashed and grey, with dotted lines; clicking one opens the Outside services view. The toolbar can filter them out.
- The copy buttons copy a plain request (`reviewRequest()`) that works in any Claude Code window; the slash command is mentioned for the terminal.
- Home: cards with repository avatars, stats and actions (Open map, Review N links, Remove); "New workspace" opens an inline form. Sidebar: repository avatars with initials replace the line glyph; no horizontal scroll.

## Alternatives Considered

| Alternative                                      | Why not                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| Add service nodes on the client from `/external` | Two requests per map and duplicate merge logic; the server already has the view |

## Consequences

- Any client of `/graph` (including MCP consumers in future) sees service nodes; they have `projectId: 'external'`.
