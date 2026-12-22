# ADR-0010: Saved provider credentials, and Gemini on Vertex AI

**Status:** Accepted (amends the "environment variables only" part of ADR-0009)
**Date:** 2026-12-22
**Feature:** assistant-mcp
**Author:** 10x-Team (Architect + Security)

## Context

ADR-0009 kept every credential in environment variables. During implementation the user asked
to set keys and connection values from the settings page, and to add Gemini, called through
Vertex AI.

## Decision

- Values entered in the settings page go to `~/.linkmap/secrets.json`, apart from
  `assistant.json`. The file is written with mode 0600, through a temporary file and a rename.
  On Windows the user profile's permissions apply.
- Only variables a registered provider declares can be stored. Values are limited to one line
  and 8 KB.
- A variable set in the real environment always wins over a stored one.
- Secret values never leave the daemon: the API returns where each value comes from, and for
  secrets only the last four characters.
- Providers are built per request from the merged environment, so a change applies without a
  restart.
- Gemini is a fourth provider module, using `@google/genai` with `vertexai: true` and its own
  message conversion. Gemini's native parts (with thought signatures) are replayed unchanged.
- A service-account key file stored in LinkMap goes to both Vertex providers through
  `google-auth-library` (pinned to the major version the Vertex SDK uses).

## Alternatives Considered

| Alternative                | Pros                           | Cons                                                  | Why Not              |
| -------------------------- | ------------------------------ | ----------------------------------------------------- | -------------------- |
| OS keychain                | Encrypted at rest              | Native module, heavier bundle                         | User chose the file  |
| Keys in assistant.json     | Simplest                       | Secrets mixed with settings that are shown and edited | Weaker separation    |
| Gemini API key (AI Studio) | No Google Cloud project needed | Not what the user uses                                | User chose Vertex AI |

## Consequences

- Positive: one place to configure every provider; no restart needed.
- Negative: plaintext keys on disk, protected only by file permissions.
- Risk: a key in the file is readable by anything running as the user. Mitigation: the
  settings page says where keys live, and the environment still takes precedence.
