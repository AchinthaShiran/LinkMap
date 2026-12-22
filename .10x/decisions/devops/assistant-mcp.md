# assistant-mcp — delivery

- Bundled into dist/linkmap by `pnpm build:cli`. New dependencies:
  - @anthropic-ai/sdk, @anthropic-ai/vertex-sdk;
  - @google/genai, google-auth-library@10;
  - @modelcontextprotocol/sdk.
- No migrations. New files appear in LINKMAP_HOME on first save: assistant.json, secrets.json.
- Rollback: check out the previous build. The extra files are ignored by older versions.
