# Status

**Feature:** ai-link-check (merged 2026-12-22); before it assistant-mcp, jvm-http, android-retrofit, workspaces-ux
**Phase:** Delivery Complete — ai-link-check

workspaces-ux: tasks 1-8 done. Tests: 127 passing. Packaged CLI smoke test passing.
Golden benchmarks: shop 6/6, chat 6/6, android 10/10, 0 extra. SkillUp acceptance: 15/15 detected.

Open: Spring Boot timing defaulted to after the Express slice.
Environment: C: full; Claude config on D:\.claude (active); pnpm store on D:.

assistant-mcp: MCP server (stdio, HTTP), Ask chat, settings with saved keys, providers Claude API, Vertex, Gemini (Vertex), Ollama; HTTP methods from arguments. Tests: 155 passing. Smoke passing.

ai-link-check: on-demand AI checks of uncertain links with per-run and monthly token budgets, Claude Code review over MCP, Console sign-in. Tests: 162 passing. Smoke passing.
