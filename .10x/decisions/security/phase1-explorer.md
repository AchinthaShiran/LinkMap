# Security — phase1-explorer

- Daemon model: loopback only + Host allow-list + Origin check + per-session bearer token in URL fragment.
- Secrets: snippets and reconstructed URLs pass through redactSecrets before storage.
- Result 2026-12-22: pass after fixing SEC-1..3. Review: reviews/2026-12-22-security-review.md
- Follow-up: CLI `init` should add `.linkmap/` to .gitignore.
