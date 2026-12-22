# ADR-0005: Distribute the CLI as one esbuild bundle with assets beside it

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** phase1-explorer
**Author:** 10x-Team (Architect + DevOps)

## Context

ADR-0002 runs TypeScript sources through tsx in development and deferred a distribution build. Users need `npx linkmap` / `npm i -g linkmap` without the monorepo, tsx or pnpm. Runtime assets: tree-sitter WASM (runtime + 2 grammars) and the built web UI.

## Decision

- `scripts/build-cli.mjs` bundles `apps/cli/src/main.ts` and every `@linkmap/*` package into `dist/linkmap/linkmap.mjs` (ESM, platform node, target node22). Third-party JS (fastify, zod, web-tree-sitter, ignore) is bundled too, so the published package has **no runtime dependencies**.
- Assets are copied beside it: `dist/linkmap/wasm/*.wasm` and `dist/linkmap/web/`.
- Code looks for assets relative to `import.meta.url` first (bundle layout) and falls back to the workspace paths (dev layout). No environment variables or build flags.
- `dist/linkmap/package.json` is generated from the root version; `npm pack` there produces the release tarball.

## Alternatives Considered

| Alternative                           | Pros                            | Cons                                                       | Why Not                                                                   |
| ------------------------------------- | ------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Publish each workspace package to npm | Reusable SDK for plugin authors | 10+ packages to version and publish; tsc build per package | Too much release work for Phase 1; revisit when third-party plugins exist |
| Node single executable (SEA)          | No Node install needed          | Per-OS binaries, WASM/asset embedding is awkward, larger   | Later, if users ask for it                                                |

## Consequences

- Positive: one tarball, zero install-time dependencies, still no native compilation.
- Negative: the plugin SDK is not published separately yet.
- Risk: a dependency that loads files by path at runtime could break when bundled. Mitigation: the smoke test runs the packed tarball end to end on the fixture.
