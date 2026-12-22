# 2. Use node:sqlite and run TypeScript sources directly in development

Date: 2026-12-22
Status: Accepted

## Context

The plan (section 3) chose SQLite through `better-sqlite3`. That module compiles native code at install time, which fails on machines without a C++ toolchain, common on Windows. Node 22.13+ ships `node:sqlite`, a synchronous SQLite binding with FTS5 enabled.

Tree-sitter has the same problem with its native bindings.

## Decision

- Storage uses `node:sqlite` behind the `GraphRepository` port. Minimum Node version is 22.13.
- Parsing uses `web-tree-sitter` (WASM) with prebuilt grammars from `tree-sitter-wasms`.
- Workspace packages export their TypeScript sources. Development and tests run through `tsx` and Vitest. A bundled build for distribution comes later.

## Consequences

- `pnpm install` needs no compiler on any platform.
- `node:sqlite` still prints an experimental warning; the CLI suppresses it.
- `sqlite-vec` must be loaded as an extension when vector search arrives (Phase 4). If that proves impractical, the port allows switching to `better-sqlite3`.
- WASM parsing is slower than native; if indexing misses the targets in plan section 13, native tree-sitter becomes an optional accelerator.
