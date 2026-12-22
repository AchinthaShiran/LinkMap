# Staff Engineer — phase1-explorer

- Plugins import only `@linkmap/plugin-sdk` (+ domain types). Layer rule to be enforced by dependency-cruiser (not yet added).
- Producers are versioned strings (e.g. `fw-express@1`) and stored in evidence.
- No secrets in snippets: snippets are truncated to 160 chars; secret redaction is a TODO before the daemon ships.
