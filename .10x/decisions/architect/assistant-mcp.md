# assistant-mcp — architecture

ADRs: 0009 (assistant and MCP), 0010 (saved credentials, Gemini).

- `@linkmap/mcp-server` is the single tool surface. It is used by `linkmap mcp` (stdio),
  `/api/v1/mcp` (Streamable HTTP, stateless, behind the session token) and the built-in chat
  (in memory, limited to one workspace, edit mode `propose`).
- `@linkmap/assistant`:
  - `ModelProvider` interface; registry plus a `createProvider` factory;
  - `AnthropicSdkProvider` base class for the Claude API, Claude on Vertex and Ollama;
  - `GeminiProvider` on its own;
  - `runAgent` loop: at most 24 tool steps, handles refusal and max_tokens, emits proposals;
  - `SettingsStore` (assistant.json) and `CredentialStore` (secrets.json).
- The daemon module `apps/daemon/src/assistant.ts` adapts WorkspaceHub through `hubSource`.
- HTTP method from arguments: the fw-react and fw-jvm-http plugins resolve a method held in a
  parameter at each call site. An unresolved method stays undefined rather than GET.
