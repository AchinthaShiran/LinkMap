# Status

**Feature:** assistant-mcp (merged 2026-12-22); before it jvm-http, android-retrofit, workspaces-ux
**Phase:** Delivery Complete — assistant-mcp

workspaces-ux: tasks 1-8 done. Tests: 127 passing. Packaged CLI smoke test passing.
Golden benchmarks: shop 6/6, chat 6/6, android 10/10, 0 extra. SkillUp acceptance: 15/15 detected.

Open: Spring Boot timing defaulted to after the Express slice.
Environment: C: full; Claude config on D:\.claude (active); pnpm store on D:.

assistant-mcp: MCP server (stdio, HTTP), Ask chat, settings with saved keys, providers Claude API, Vertex, Gemini (Vertex), Ollama; HTTP methods from arguments. Tests: 155 passing. Smoke passing.
