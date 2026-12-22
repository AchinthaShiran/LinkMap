# ADR-0003: Per-file facts and two-phase extraction

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** phase1-explorer
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Indexing must be incremental (plan section 6.5): saving one file should update the graph in under a second. Cross-file and cross-repo relationships cannot be known while a single file is parsed.

## Decision

- Extractors emit **facts** per file: declared nodes, local edges (file contains function), and unresolved **references** (HTTP calls, symbol calls/renders).
- Facts are stored keyed by (project, file) and replaced wholesale when the file's content hash changes.
- A separate **linker** turns references into edges for the whole workspace. Its output lives in its own tables and is fully rebuildable.
- Plugins declare a phase. `declare` plugins (languages, frameworks that declare endpoints) run before `reference` plugins. Attribution of a reference to its enclosing node happens when facts are built, so plugin order inside a phase does not matter.
- Node ids are hashes of natural keys (project, kind, path, qualified name), so user decisions and annotations survive re-indexing.

## Alternatives Considered

| Alternative                      | Pros                       | Cons                                                                                  | Why Not                   |
| -------------------------------- | -------------------------- | ------------------------------------------------------------------------------------- | ------------------------- |
| Extractors write edges directly  | Simpler                    | Cannot resolve targets in other files or repos; incremental updates leave stale edges | Breaks cross-repo linking |
| Whole-project re-index on change | No incremental bookkeeping | Seconds to minutes per save on large repos                                            | Misses the latency target |

## Consequences

### Positive

- Re-indexing a file touches only its own rows.
- Linker rules can change and be re-run without re-parsing.

### Negative

- Linking is currently a full pass over all references. Fine for Phase 1 sizes; needs key-based incremental re-linking later (plan 6.3).

### Risks

- Moving a function to another file changes its id (path is in the key). Mitigation later: match moved nodes by name and signature when diffing.

## Dependencies

- ADR-0002 (storage and parser).
