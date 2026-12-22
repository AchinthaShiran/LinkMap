# Security review — phase1-explorer

**Date:** 2026-12-22 · **Scope:** local daemon (apps/daemon), web token handling (apps/web/src/api.ts), stored snippets (plugin-sdk redaction) · **Verdict:** Pass after fixes

## Threat model

LinkMap runs on the developer's machine and reads their source code. The main threats are:

1. A website the user visits calling the local API (CSRF, DNS rebinding) to read code or trigger indexing.
2. Secrets in source code being copied into the graph database and shown in the UI.
3. The static file server exposing files outside the web root.

## Controls verified

| Control                                                                         | How checked                      |
| ------------------------------------------------------------------------------- | -------------------------------- |
| Listens on 127.0.0.1 only                                                       | netstat during live run          |
| Host header allow-list (DNS rebinding)                                          | live: 421                        |
| Origin check, including `Origin: null`                                          | live: 403                        |
| Per-session 256-bit bearer token, constant-time compare                         | live: 401 without token          |
| Token passed in URL fragment, moved to sessionStorage, removed from address bar | code review                      |
| No raw HTML rendering (no dangerouslySetInnerHTML/innerHTML)                    | grep                             |
| CSP `default-src 'self'`, `frame-ancestors 'none'`, nosniff, no-referrer        | live headers                     |
| 64 KB body limit                                                                | test: 413                        |
| Errors do not leak stack traces                                                 | code review + live 500 body      |
| Path traversal on static files                                                  | tests: 4 encodings, never served |

## Findings

| ID    | Severity | Finding                                                                                                                                               | Status                           |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| SEC-1 | Medium   | The reconstructed request URL was stored and shown without redaction, so `https://user:pass@host` or `?api_key=` in code reached the database and UI. | Fixed: URL redacted; tests added |
| SEC-2 | Low      | Bearer tokens and secret query parameters were not matched by the redaction patterns.                                                                 | Fixed: patterns + tests          |
| SEC-3 | Low      | Refused static paths returned 500 (see QA-1).                                                                                                         | Fixed                            |

SDK_VERSION bumped to 3 so existing workspaces re-extract and drop unredacted values on the next scan.

## Accepted risks

- Redaction is pattern-based and will miss unusual secret formats. Snippets are short (160 chars), which limits exposure.
- Anyone holding the token can index any folder the user can read. The token only exists in the terminal output and that browser tab.
- CSP allows inline styles (`'unsafe-inline'` for style-src). Script injection is still blocked.
- `.linkmap/` holds code excerpts. It should be in `.gitignore`; the CLI does not add it yet (follow-up).

## assistant-mcp

See decisions/security/assistant-mcp.md and ADR-0010. No blocking findings. Accepted risk:
plaintext keys in an owner-only file.

## ai-link-check

Opt-in per workspace. Model output restricted to candidate ids. MCP suggest_link gated by the AI-check allowance, decide_link by the edit allowance. Only uncertain-call snippets leave the machine.
