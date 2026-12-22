# assistant-mcp — operations

- Provider status comes from `GET /api/v1/assistant`: ready, plus a summary and what to fix.
- Ollama status pings `/api/tags` with a 2 s timeout.
- Chat errors stream as an `error` event; internal errors go to the daemon log only.
- Runbook:
  - "Assistant not set up": open /settings, fill in the connection or set the variables, then
    ask again.
  - An MCP client can't connect over HTTP: the token changes each time LinkMap starts, so use
    `linkmap mcp`.
