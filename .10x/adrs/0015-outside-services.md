# ADR-0015: Outside services view and repository context in review

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** review-context

## Context

Users want to see which outside APIs their code calls (Vertex AI and similar), and the review queue did not say which repository a call or candidate endpoint lives in.

## Decision

- New daemon route `GET /w/:ws/external` (apps/daemon/src/external.ts), computed on read and cached per repository by `changeMark()`. It merges two sources:
  1. stored HTTP references whose URL has an external host;
  2. imports of known service libraries, found by scanning the indexed source files (TS/JS, Python, Kotlin, Java) with import regexes against a small catalogue (Vertex AI, Gemini, Claude API, OpenAI, Stripe, Firebase, Supabase, AWS, Azure, Twilio, SendGrid, Google Cloud).
- New "Outside services" view; a service's hosts can be skipped in review (reuses ignored hosts).
- Review queue shows a coloured repository tag on each call and each candidate endpoint.
- Settings split into tabs: Claude Code, Model in LinkMap, AI link checks, File changes, How MCP works (`#tab` in the address).

## Alternatives Considered

| Alternative                                  | Why not                                                                                       |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Store imports as graph facts during indexing | Needs plugin and schema changes across four languages; the read-time scan is cheap and cached |
| Treat SDK calls as HTTP references           | SDK calls have no URL; the catalogue match on imports is what identifies them                 |

## Consequences

- Detection is by import, so a service wrapped behind a company-internal package is missed.
- Reading files on the first request after each change costs some I/O on large workspaces.
