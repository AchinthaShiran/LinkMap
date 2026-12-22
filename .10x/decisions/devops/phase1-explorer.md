# DevOps — phase1-explorer

- CI: `.github/workflows/ci.yml` runs lint, typecheck, tests and the web build on every PR and on pushes to main.
- Matrix: Ubuntu + Windows, Node 22 (minimum supported, ADR-0002) and 24. Windows is included because no-native-build installs are a product promise.
- pnpm version comes from `packageManager` in package.json; installs use `--frozen-lockfile`.
- Read-only token permissions; superseded runs on the same ref are cancelled.
- Not yet: release packaging (bundled CLI build), which is after Phase 1 verification.
