# ADR-0018: Agents connect to the running server with a lasting MCP key

**Status:** Accepted
**Date:** 2026-12-22

## Context

Agents configured with `linkmap mcp` (stdio) start their own copy of LinkMap and keep its code until the agent restarts, so fixes did not reach them. The HTTP MCP endpoint needed the session token, which changes on every start.

## Decision

The daemon keeps an owner-only `<home>/mcp-key`, created once. The guard accepts it as a bearer token for `/api/v1/mcp` only. Settings show an HTTP MCP config (any client) and the Claude Code connect button registers the HTTP server. Stdio stays as an option.

## Alternatives

- Keep stdio and tell users to reconnect after updates: the confusion the user reported.
- Fixed session token: would open the whole API to anything that reads the agent config.

## Consequences

LinkMap must be running (`linkmap serve`) for agents to use it. The key sits in agent configs; it opens only MCP, which still honours per-workspace edit and AI-check permissions and approvals.
