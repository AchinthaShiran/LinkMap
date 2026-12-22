# SDE — phase1-explorer

Built so far (22 tests passing, typecheck + lint clean):

- packages/domain, packages/graph-store, packages/plugin-sdk, packages/plugins/{lang-typescript,fw-react,fw-express}

Deviations from plan: node:sqlite and web-tree-sitter instead of native modules (ADR-0002). Extraction is single-threaded for now (plan says worker pool) — tech debt, revisit when benchmarks exist.
