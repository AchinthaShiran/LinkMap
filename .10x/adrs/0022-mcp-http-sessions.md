# ADR-0022: MCP sessions over HTTP, so agents can be asked for approval

**Status:** Accepted
**Date:** 2026-12-22

## Context

The HTTP MCP endpoint was stateless: a new server for every request. The server forgot each client's capabilities and name between calls, so it could never ask for approval in the agent's chat. Every edit and link decision fell back to the Approvals page.

## Decision

- **Sessions:** an `initialize` request opens a session (a random UUID, returned as `mcp-session-id`). Later requests with that header reach the same server. Sessions close after 30 minutes idle, and at most 50 are kept (the oldest is closed first). An unknown session gets a 404, so the client starts a new one. Requests with no session are still served statelessly.
- **Approval questions:** these are tied to the tool call through `relatedRequestId`, recorded per call with `AsyncLocalStorage`. The question then travels on the call's own response stream, which every client reads, rather than on the optional GET stream.
- **The plugin bridge:** it stores the session id and streams SSE replies as they arrive. When LinkMap restarts and answers 404, the bridge replays the agent's `initialize` quietly and retries.

## Alternatives

| Alternative                                   | Why not                                                      |
| --------------------------------------------- | ------------------------------------------------------------ |
| Keep stateless and rely on the Approvals page | This is the problem being solved.                            |
| Open the GET stream in the bridge             | Clients that connect directly would still miss the question. |

## Consequences

- The audit trail names agents by the name they gave at `initialize`.
- Sessions live in memory: restarting LinkMap ends them, and clients reconnect.
