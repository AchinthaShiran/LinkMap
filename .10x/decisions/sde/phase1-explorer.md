# SDE — phase1-explorer

Built: 51 tests passing, typecheck and lint clean.

Phase 1 success criterion met on fixtures/shop: `linkmap trace Checkout src/controllers/orders.js#createOrder` goes component -> handler -> API client -> POST /api/orders -> controller.

Tech debt:

- Extraction single-threaded (plan: worker pool).
- Linking is a full pass each scan (plan: incremental by key).
- Fixture is easy; need a harder one (generic paths, nested routers, collisions).
- Secret redaction in snippets missing; required before the daemon.
- No file watcher; `scan` is manual.

Bugs found and fixed: cross-project express mount collision; CLI `add` resolved paths against process cwd; plugin upgrades did not re-extract unchanged files.

## Delivery and follow-ups (2026-12-22)

- scripts/build-cli.mjs, scripts/smoke-cli.mjs; parser and CLI look for bundled assets next to the bundle first.
- `linkmap --version` (reads package.json beside the bundle or the repo root).
- Scan reports files with syntax errors (`IndexSummary.syntaxErrors`, also in the API's ScanResponse).
- `init` writes `.linkmap/.gitignore` with `*` so code excerpts never get committed.
- Root package.json: version 0.1.0, license Apache-2.0 (as stated in README).
- Tests: 80 passing.
