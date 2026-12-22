# pick-unmatched (SDE)

- `uncertainCalls(repo, { includeUnmatched: true })` also returns internal unresolved calls with no candidate endpoint, as kind `unmatched` (external calls stay out).
- MCP `uncertain_links` and `suggest_link` pass `includeUnmatched`; the daemon's paid AI check keeps the old defaults, so no tokens go on calls it cannot pick for.
- `suggest_link` accepts any endpoint id (checked against the graph) for unmatched calls; other calls still need a listed candidate.
- `uncertain_links` tells the agent to find the endpoint with search/read_file, or answer "none".
