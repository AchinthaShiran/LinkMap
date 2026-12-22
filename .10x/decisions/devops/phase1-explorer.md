# DevOps — phase1-explorer

- CI: `.github/workflows/ci.yml` runs lint, typecheck, tests and the web build on every PR and on pushes to main.
- Matrix: Ubuntu + Windows, Node 22 (minimum supported, ADR-0002) and 24. Windows is included because no-native-build installs are a product promise.
- pnpm version comes from `packageManager` in package.json; installs use `--frozen-lockfile`.
- Read-only token permissions; superseded runs on the same ref are cancelled.
- Not yet: release packaging (bundled CLI build), which is after Phase 1 verification.

## Delivery (2026-12-22)

- Packaging per ADR-0005: `pnpm build:cli` -> `dist/linkmap/` (entry `linkmap.mjs`, bundle `cli.mjs`, `wasm/`, `web/`, generated package.json). Zero runtime dependencies; tarball 4.4 MB.
- `pnpm smoke:cli` packs the tarball, installs it into an empty temp folder and runs init/add/scan/show on fixtures/shop. Runs in CI on all four matrix jobs.
- Release: `.github/workflows/release.yml` on `v*` tags: checks, tag/version match, build, smoke, GitHub Release with the tarball. npm publish stays manual (docs/RELEASING.md).
- Rollback: deprecate + patch on npm; schema only migrates forward, so downgrade means deleting `.linkmap/` (docs/RELEASING.md).
- Bugs the smoke test caught before release: `__dirname` undefined in the ESM bundle (web-tree-sitter); SQLite warning filter ran too late because ESM hoists imports; CLI did nothing when not the entry module.
