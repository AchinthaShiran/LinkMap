# Assistant, MCP server and HTTP methods from arguments — design

**Feature slug:** assistant-mcp
**Approved:** 2026-12-22 (with the change: providers loosely coupled behind an interface + factory)

## Goal

Use LinkMap as a knowledge base for changing projects: outside agents connect over MCP, and a built-in chat answers questions about the map and, when allowed, proposes edits.

## Decisions from the user

- Providers: Anthropic API, Google Vertex AI, Ollama.
- Credentials: environment only (ANTHROPIC_API_KEY or `ant auth login`; gcloud ADC + ANTHROPIC_VERTEX_PROJECT_ID / CLOUD_ML_REGION; OLLAMA_HOST). LinkMap stores only non-secret choices (provider, model, edits switch).
- Access: read always; edits only when "Allow file edits" is on for the workspace.
- MCP transports: stdio (`linkmap mcp`) and Streamable HTTP on the daemon (`/mcp`, same token and loopback rules).
- Providers are separate modules behind `ModelProvider`, created by a factory over a registry.

## Components

1. `packages/assistant`
   - `ModelProvider` interface, neutral message/event types, `createProvider(settings)` factory + registry.
   - Providers: `anthropic.ts`, `vertex.ts` (share `AnthropicSdkProvider` base), `ollama.ts` (own module, uses Ollama's Anthropic-compatible `/v1/messages` today).
   - Agent loop `runAgent`: stream a turn, run tool calls through an MCP client, repeat until the model ends the turn (max 24 tool rounds).
   - Settings store `~/.linkmap/assistant.json` (provider, model, per-workspace allowEdits).
2. `packages/mcp-server`
   - `createLinkMapMcpServer({ hub, workspace?, editMode })` registering tools:
     list_workspaces, search, get_node, links_between, impact, trace, unresolved_calls, read_file; edit_file, create_file when allowed.
   - editMode `direct` (outside clients, rely on their approvals) or `propose` (built-in chat: returns a proposal, the UI applies it).
   - File guard: inside a project root (real paths), no `.git`, `.linkmap`, `.env*`, key files; 256 KB read limit.
3. Daemon: `/mcp` Streamable HTTP; `/api/v1/assistant/settings`, `/status`; `/api/v1/w/:ws/assistant/chat` (SSE); `/w/:ws/assistant/apply-edit`.
4. CLI: `linkmap mcp [--workspace <name|id>]`.
5. Web: Assistant settings page; "Ask" view with streaming answers, tool steps, edit proposals with Apply.
6. HTTP methods from arguments: functions that pass a parameter into `requestMethod`/`setRequestMethod`/OkHttp `.method()`/fetch `method:` become wrappers with `methodParam`; call sites supply the literal.

## Error handling

- Provider not configured: status explains which env var or sign-in is missing; chat shows it instead of failing.
- Tool errors return `isError` results to the model; model/API errors end the stream with a readable error event.
- Refusal / max_tokens stop reasons are reported in the chat.

## Testing

- Unit: factory/registry, each provider's status from env, agent loop with a fake provider and an in-memory MCP client, file guard, edit modes.
- Integration: MCP server over in-memory transport against the shop fixture; daemon `/mcp` requires the token.
- Method-from-argument: Kotlin and JS fixtures.
