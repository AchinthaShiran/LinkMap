# ADR-0011: AI checks for uncertain links, run on demand and within budgets

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** ai-link-check

## Context

Deterministic matching leaves some calls unresolved or ambiguous. A model can read the call and
a short list of candidates and pick one. The user wants tokens spent sparingly, under limits
they set, and wants to use their Claude subscription where possible.

## Decision

- Run only on demand, from the review list, for eligible calls.
- The model chooses only among the listed candidates, and its results are stored as `inferred`
  with AI evidence.
- Results are cached per input hash; limits per run and per month are enforced in the daemon.
- The same data is exposed over MCP, so Claude Code can do the review on the user's
  subscription.
- A Console sign-in is supported for the Claude API. A claude.ai subscription is not used
  inside LinkMap.

## Alternatives Considered

| Alternative                          | Why not                                                  |
| ------------------------------------ | -------------------------------------------------------- |
| Run on every scan                    | Spends tokens without a click; the user chose the button |
| Let the model propose any endpoint   | Invented links; unverifiable                             |
| Auto-confirm high-confidence answers | Confirmed must mean a person checked it                  |
| Reuse a claude.ai subscription login | Not permitted for third-party apps                       |

## Consequences

- Positive: fewer unresolved links at a bounded cost; zero LinkMap token cost through Claude
  Code.
- Negative: a new evidence producer and cache table; a schema migration.
- Risk: a wrong AI pick looks plausible. Mitigation: it stays "inferred", labelled AI, with the
  reason shown.

## Addendum (2026-12-22): sign-in button

Assistant settings gets a "Sign in with Claude Console" button. The daemon runs the fixed command `ant auth login` (POST /api/v1/assistant/console-login, session token required); nothing from the request reaches the process. It looks `ant` up on PATH first and answers 404 `ant_missing` if absent. On Windows it uses a shell so .cmd shims work. The page re-checks provider status every 3 s for up to 3 minutes.
