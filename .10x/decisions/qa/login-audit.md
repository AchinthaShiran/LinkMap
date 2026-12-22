# login-audit (QA)

- New apps/daemon/test/auth.test.ts: setup once only, page header required, cookie flags, no secrets in account.json or audit, sign-in/out, lockout, password change, audit entries and filter.
- MCP-over-HTTP test asserts the agent tool call is audited.
- Manual: scratch server on 4830 — create-account page screenshot, setup/wrong password/change/audit through the API.
- 184 tests pass, typecheck clean, CLI builds. Lint: only the pre-existing LinksPanel warning.
