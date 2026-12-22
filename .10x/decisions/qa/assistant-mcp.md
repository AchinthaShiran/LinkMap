# assistant-mcp — QA

- 155 tests pass:
  - mcp-server: tools, file guard, edit modes;
  - assistant: agent loop with a scripted provider (tool round trip, proposals, refusal, step
    limit, provider error), factory, status, native replay, settings, credentials, Gemini
    conversion;
  - daemon: MCP over real HTTP with and without the token, settings, credentials never echoed,
    SSE chat, propose then apply, 403/409 paths;
  - plugins: wrapper method parameters, imported leading verb, Kotlin and Java helpers.
- Packaged CLI: the smoke test passes; `linkmap mcp` answers initialize and tools/list over
  stdio.
- Live run: local Ollama (gemma4:e2b) through the daemon called tools correctly. A real-model
  final answer was not confirmed. Claude API, Vertex and Gemini were not exercised (no
  credentials).
- Regression on real repos (read only, temporary home): SpendWise keeps its backend link, and
  Drive calls rose from 1 to 5, each with the correct method.
