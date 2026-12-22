# ADR-0005: Local daemon security model

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** phase1-explorer
**Author:** 10x-Team (Architect + Security Engineer)

## Context

The daemon exposes source-derived data (names, paths, snippets) over HTTP so the web UI can show it. Any local process and any website open in the user's browser can try to reach a localhost port.

## Decision

- Listen on 127.0.0.1 only.
- A random 256-bit token is generated per run. The browser receives it once in the URL fragment (`/#token=...`), which browsers never send to servers or put in Referer. The UI keeps it in sessionStorage and sends `Authorization: Bearer`.
- Every request must have a Host header equal to the loopback address and port (blocks DNS rebinding). Requests with an Origin header from anywhere else are refused. No CORS headers are ever sent.
- Static UI files are served without the token; all `/api/` routes require it.
- Strict CSP, `nosniff`, `no-referrer`, 64 KB body limit, Zod validation on every input.
- Snippets are redacted for secrets at extraction time (plugin-sdk `redactSecrets`).

## Alternatives Considered

| Alternative              | Pros                    | Cons                                                                    | Why Not                |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------- | ---------------------- |
| No auth on loopback      | Simplest                | Any website can read the graph via DNS rebinding; any local process can | Leaks source structure |
| Cookie session           | Automatic               | Needs CSRF protection; cookies leak across ports on localhost           | More moving parts      |
| Unix socket / named pipe | OS-level access control | Browsers cannot talk to it                                              | Breaks the web UI      |

## Consequences

### Positive

- Other websites and local users without the link cannot read data.

### Negative

- Reloading in a new tab needs the link again (token is per tab in sessionStorage).

### Risks

- A process running as the same user can still read the token from memory or the terminal. Accepted: same-user processes are inside the trust boundary.
