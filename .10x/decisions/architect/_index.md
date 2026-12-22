# Architect — index

- Hexagonal: `domain` (types + ports, no deps) <- adapters (`graph-store`), pipeline (`indexer`, `linker`), query (`graph-engine`), apps (`cli`, `daemon`, `web`).
- ADRs: 0002 storage/parser, 0003 per-file facts, 0004 HTTP matching.

Features: [phase1-explorer](phase1-explorer.md)

- [android-retrofit](android-retrofit.md) — Kotlin + Retrofit, ADR-0007
- assistant-mcp: [assistant-mcp.md](assistant-mcp.md), ADR-0009, ADR-0010
- [ai-link-check](ai-link-check.md) — on-demand AI picks for uncertain links (ADR-0011)
- [claude-code-sync](claude-code-sync.md) — live change stream and review_links prompt (ADR-0012)
- [ui-revamp](ui-revamp.md) — new shell, tokens, guided flows (ADR-0013)
