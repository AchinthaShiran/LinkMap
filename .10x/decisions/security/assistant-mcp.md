# assistant-mcp — security

Threats and controls:

- **Other local sites or programs reaching /mcp:** the same Host, Origin and bearer-token
  guard as the rest of the API.
- **Model reading secrets:** the file guard blocks .env*, key stores, credentials files, .git,
  .linkmap and node_modules; reads are capped at 256 KB; real paths must stay inside the
  project.
- **Unwanted writes:**
  - edits are off per workspace by default;
  - chat edits are only proposals until the person clicks Apply, and Apply re-checks
    `allowEdits` and that the old text occurs exactly once;
  - MCP clients write directly, but only where allowed.
- **Prompt injection from code:** the system prompt and MCP instructions say file contents are
  data; edits still need permission (and a click in chat).
- **Credentials:**
  - stored owner-only in secrets.json;
  - only known names, one line each;
  - the environment wins;
  - secrets are never returned, only the last four characters;
  - the test asserts a saved key is absent from the response.
- **Chat conversation replay:** the client sends history back; it is the user's own data
  behind the token. Bodies are limited to 16 MB and validated with zod.

Residual risk: keys are plaintext on disk (ADR-0010).
