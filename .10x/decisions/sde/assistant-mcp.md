# assistant-mcp — what was built

- packages/mcp-server: 12 tools (map, files, edits); a file guard blocks secrets, .git,
  .linkmap and node_modules.
- packages/assistant: four providers, the factory, the agent loop, the settings and credential
  stores.
- Daemon:
  - `/api/v1/mcp`;
  - `/api/v1/assistant` (GET and PUT);
  - `/api/v1/assistant/credentials` (PUT);
  - `/api/v1/w/:ws/assistant/chat` (SSE);
  - `/api/v1/w/:ws/assistant/apply`.
- CLI: `linkmap mcp [-w dir]`.
- Web: Ask view (streamed answers, lookups shown as a route, diffs with Apply), and a settings
  page at /settings (provider, model, connection values, per-workspace file changes, MCP
  snippets).
- Methods from arguments:
  - JS/TS wrappers take the URL and the method from any parameter, including defaults; an
    imported call reads a leading method literal (`request('POST', '/x')`).
  - Kotlin/Java: `requestMethod`, `setRequestMethod`, OkHttp `.method()` and Ktor
    `HttpMethod.parse()` fed by a variable are resolved per caller in the same file, including
    Kotlin named arguments.
  - Plugin versions bumped: fw-react-http 4, fw-jvm-http 2.

Deviations:

- Keys can be saved from the UI (ADR-0010).
- Gemini added.

Tech debt:

- Method parameters are resolved only for callers in the same file (JVM), or for imported
  calls with a leading literal (JS).
- One daemon test assumes ANTHROPIC_API_KEY is unset in the environment.
- The LinksPanel aria-label lint error was there before this feature.
