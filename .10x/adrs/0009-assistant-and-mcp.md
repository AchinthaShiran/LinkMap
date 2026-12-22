# ADR-0009: Assistant providers behind an interface, MCP as the single tool surface

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** assistant-mcp

## Context

Users want to ask questions about their mapped system and have agents use the map to change code. They use different model providers (Anthropic API, Vertex AI, local Ollama) and different agent clients (Claude Code, Claude Desktop, their own).

## Decision

- One tool surface: an MCP server. Outside clients connect over stdio or Streamable HTTP; the built-in chat connects in-process through the same MCP client API, so both see identical tools.
- The built-in chat runs its own loop on the user's machine (Messages-style streaming + client tools). Tools are local (SQLite graph, repository files), so a hosted agent would round-trip every call anyway.
- `ModelProvider` interface + factory/registry. Each provider is its own module; the loop depends only on neutral types. Anthropic and Vertex share an SDK-based base class; Ollama is separate so it can switch protocols without touching the rest.
- Secrets come only from the environment. Edits are off by default per workspace; the built-in chat only proposes edits and the user applies them.

## Alternatives Considered

| Alternative                                      | Pros                | Cons                                                                             | Why Not                               |
| ------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------- | ------------------------------------- |
| Managed Agents for the chat                      | No loop to maintain | Every tool call returns to the local machine; no Ollama; needs Anthropic hosting | Local tools and Ollama rule it out    |
| Separate REST tools for chat and MCP for clients | Simpler chat        | Two tool surfaces drift                                                          | One surface keeps behaviour identical |
| One Anthropic client with base URL per provider  | Less code           | Couples providers; Vertex needs its own auth client                              | User asked for loose coupling         |

## Consequences

- Positive: any MCP client gets the map; adding a provider is one module + a registry entry.
- Negative: the chat loop (streaming, tool rounds, stop reasons) is ours to maintain.
- Risks: prompt injection from repository text steering edits. Mitigation: edits off by default, proposals need a click, file guard, tool results framed as data.
