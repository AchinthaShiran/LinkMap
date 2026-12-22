# ADR-0017: Diagrams, open-in-LinkMap links and approvals for agents over MCP

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** ide-approvals

## Context

People drive LinkMap from Claude Code over MCP. They want to see what the tools found without leaving the IDE, and to approve actions that change things (file edits, confirming or rejecting links) where they are working, with LinkMap as the fallback.

## Decision

1. **Diagrams in replies.** `trace`, `impact`, `get_node` and `links_between` replies include a small text diagram (box-drawing characters), which every Claude Code window shows.
2. **Open-in-LinkMap links.** When a LinkMap server is running, it writes its address and session key to `~/.linkmap/daemon.json` (owner-only, removed on exit). The MCP tools read it and end replies with a link such as `http://127.0.0.1:4820/w/<ws>?focus=<node>#token=…`. Without a running server they say how to start one.
3. **Approvals, both ways.** `edit_file`, `create_file` and `decide_link` (when run directly, not in LinkMap's own chat) go through one gate:
   - if the client supports MCP elicitation, the tool asks the person in Claude Code (Approve / Decline, with the change shown);
   - Approve runs it; Decline stops it;
   - no elicitation support, no answer within 5 minutes, or a dismissed question: the action is saved as a pending approval in the workspace database, and the reply says it is waiting in LinkMap.
   - The LinkMap web app lists pending approvals (new "Approvals" view with a count); Approve runs the action from the daemon, Decline drops it.
     The existing settings still apply first: edits need "allow edits", picks need AI checks on.

## Alternatives Considered

| Alternative                                      | Why not                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| Rely on Claude Code's own tool permission prompt | It shows raw arguments, not the change in context, and nothing waits in LinkMap |
| Rendered map images in replies                   | Not every Claude Code window shows images; costs tokens                         |
| Ask only in LinkMap                              | Breaks the flow for someone working in the IDE                                  |

## Consequences

- New table `pending_action` (migration), repository methods, daemon routes `GET /approvals`, `POST /approvals/:id`.
- `daemon.json` holds a session key; it is owner-only like `secrets.json`, local only, and changes on every start.
- An action approved in LinkMap re-checks the edit (old text must still match) before applying.
