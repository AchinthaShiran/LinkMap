# ADR-0019: Owner sign-in and an audit trail

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** login-audit

## Context

The web app used a per-start session token passed in the URL (#token=…), so every restart meant a new link. There was no record of who (the user, an agent, LinkMap's AI) changed or read what.

## Decision

- One owner account in `<home>/account.json` (owner-only): username, scrypt hash (N=16384, r=8, p=1, 16-byte salt), sha256 of session ids. First run shows "Create your account"; setup is refused once an account exists.
- Sessions: HttpOnly, SameSite=Strict cookie, 30 days, kept across restarts. Changes also need the `x-linkmap: 1` header (forces a CORS preflight from other sites). 5 wrong passwords pause sign-in for 30 s. Changing the password ends other sessions.
- Agents keep the lasting MCP key (ADR-0018). The internal bearer token stays for tests and tooling but is no longer printed or put in links.
- Audit trail: append-only SQLite `<home>/audit.db` shared by `serve` and `mcp`. Records sign-ins (incl. failures), every API change (route, caller, redacted body, status), every MCP tool call (reads and changes, by client name, falling back to User-Agent on stateless HTTP), the built-in assistant's tool calls, and each AI link check with its token count. Keys named like password/secret/token/key/cookie are replaced with [hidden]; text is cut at 500 characters.

## Alternatives

| Alternative                | Why not                                                   |
| -------------------------- | --------------------------------------------------------- |
| Keep the token link        | The restart pain the user reported.                       |
| OS keychain / system login | Platform-specific; overkill for a local single-user tool. |
| Audit in each workspace DB | Sign-ins and settings belong to no workspace.             |

## Consequences

- Forgotten password: delete account.json and restart (workspaces stay). Documented on the sign-in page.
- Agent-read logging makes the trail grow; there is no retention limit yet (follow-up).
- Stateless HTTP MCP cannot see the client's name per call; the User-Agent stands in.
