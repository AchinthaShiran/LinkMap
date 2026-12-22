# ADR-0020: Claude Code plugin with a dependency-free MCP bridge

**Status:** Accepted
**Date:** 2026-12-22

## Context

Users should install LinkMap into Claude Code in one step. A plugin's config is the same for everyone, so it cannot hold a user's MCP key, and running `linkmap mcp` inside the agent brings back stale versions (ADR-0018).

## Decision

The repo is a plugin marketplace (`.claude-plugin/marketplace.json`) with one plugin in `plugin/`: a manifest, `.mcp.json` starting `node ${CLAUDE_PLUGIN_ROOT}/bridge/linkmap-bridge.mjs`, and two skills (`linkmap`, `review-links`). The bridge uses only Node: it reads `<home>/daemon.json` and `<home>/mcp-key` on each message and POSTs the JSON-RPC message to the running server's `/api/v1/mcp`, writing JSON or SSE replies to stdout. It names the agent from `initialize` in its User-Agent so the audit trail shows it. With no server it runs `linkmap mcp`; with no LinkMap it answers with how to start it.

## Alternatives

| Alternative                          | Why not                                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `npx <package> mcp`                  | Needs an npm package; each agent runs its own, possibly stale, copy; `npx` needs `cmd /c` on Windows. |
| HTTP entry with `${user_config.key}` | Every user must find and paste a key.                                                                 |
| Bridge built on the MCP SDK          | Would need installing dependencies inside the plugin.                                                 |

## Consequences

- Agent-to-user questions (elicitation) still fall back to the Approvals page, as with HTTP.
- The bridge must stay compatible with the server's MCP endpoint; covered by apps/daemon/test/bridge.test.ts.
