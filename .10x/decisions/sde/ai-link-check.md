# SDE: ai-link-check

Built: packages/link-check (select, run, 5 tests); graph-store tables ai_suggestion and ai_usage; linker reads AI suggestions; providers report token usage and take maxTokens/effort; Console sign-in (ant auth login) detected for the Claude API; daemon GET/POST /api/v1/w/:ws/ai-check (SSE, holds the scan slot); MCP tools uncertain_links, suggest_link, decide_link; web AiCheckBar on the review list, AiNote per item, settings section with provider, model, limits and per-workspace allow list.

Deviations: none from the spec. Debt: token estimate is a character-count heuristic (chars/4); no live model test was run.

Follow-up: console-login route (apps/daemon/src/console-login.ts) and ConsoleSignIn button on the Claude API card; daemon test covers start and missing-ant. Not tested with a real `ant` install (not present on the dev machine).
