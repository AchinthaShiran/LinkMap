# ADR-0025: Doc comments and docstrings as node metadata

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** docstrings

## Context

Functions, endpoints and components often carry a docstring or doc comment that says what they
do and why. Agents and people reading the map had only names and paths.

## Decision

- `FactsBuilder.declare` reads the documentation for each declared node from its syntax node: a
  Python docstring, or the comment directly above it (JSDoc, KDoc, Javadoc, line comments),
  looking through `export`, decorators and variable declarations, and inside the previous node
  where tree-sitter attaches the comment there. Cleaned, dedented, tool directives dropped,
  secrets redacted, capped at 1,200 characters. Stored as `props.doc`.
- One place covers every plugin and language, with no per-plugin code.
- The search index gains a `doc` column, weighted below name and path (migration; SDK version 5
  forces re-extraction on the next scan).
- Shown in the node panel and in MCP `get_node`, marked as data from the code.
- Per-workspace switch in Workspace settings, on by default (`docsOff` list). The indexer reads it
  at each scan and includes it in the file fingerprint, so a change re-extracts.

## Alternatives Considered

| Alternative                 | Pros             | Cons                                     | Why Not                                               |
| --------------------------- | ---------------- | ---------------------------------------- | ----------------------------------------------------- |
| Per-plugin extraction       | Language-precise | Nine plugins to change, easy to miss one | Comment placement is the same idea across grammars    |
| Embed docs in memory search | Semantic matches | Mixes code facts with notes; heavier     | Full-text search on docs is enough for now            |
| Global switch               | Simpler          | Scanning is per workspace                | Workspace settings already hold scan-adjacent choices |

## Consequences

- Bigger node props and index; capped per node.
- Doc text is code-authored and could contain instructions: it is labelled as data for agents.
