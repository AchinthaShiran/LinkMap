# Architect: ai-link-check

See ADR-0011. New package packages/link-check selects uncertain calls (unresolved with suggestions, or inferred with the top two candidates within 0.15), sends them in batches of 10 with a forced record_matches tool, and validates every pick against that call's candidate ids. Results are stored as AiSuggestion rows; the linker turns a valid pick into an inferred edge (score 0.8 / 0.65 / 0.5 by confidence). A human decision always wins. Claude Code can do the same over MCP with uncertain_links and suggest_link, so a subscription user pays nothing through LinkMap.
