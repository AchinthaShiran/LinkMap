# Handoff

assistant-mcp is merged into main. To try it:
1. Rebuild with `pnpm build:cli`, then run `linkmap serve`.
2. Open Assistant (top right) and pick a provider. Enter its connection, or set the
   environment variables.
3. In a workspace, choose Ask.
4. For other agents: `claude mcp add linkmap -- node <dist>/linkmap.mjs mcp`.

Open items:
- Method parameters across files for JVM helpers.
- A live check against the Claude API, Vertex and Gemini.
- The LinksPanel aria-label lint error.
