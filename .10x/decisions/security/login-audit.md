# login-audit (Security)

- Threats covered: other local sites (Host/Origin checks, SameSite=Strict, x-linkmap header on changes), password guessing (5 failures → 30 s pause, timing-safe compares, hash on missing account), stolen account file (scrypt hash, hashed session ids, 0600), secrets in logs (redaction by key name; passwords never reach the audit hook — /auth routes log their own entries).
- MCP key opens only /api/v1/mcp. Internal token no longer leaves the process.
- Open: no audit retention/rotation; lockout is per process, not per IP (single local user).
