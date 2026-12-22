# ADR-0006: Workspace registry with one database per workspace

**Status:** Accepted · **Date:** 2026-12-22 · **Feature:** workspaces-ux · **Author:** 10x-Team (Architect + Staff Engineer)

## Context

Users keep several unrelated systems (e.g. a shop and SkillUp). With one workspace, repos from different systems were linked to each other by fuzzy matching, producing false links. The user chose a workspace switcher.

## Decision

Keep one SQLite database per workspace (unchanged schema) and add a user-level registry file (`~/.linkmap/workspaces.json`, overridable with `LINKMAP_HOME`). The daemon serves all registered workspaces and scopes every graph route by workspace id (`/api/v1/w/:ws/...`).

## Alternatives Considered

| Alternative                                                                   | Pros                                 | Cons                                                                                       | Why Not                                |
| ----------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------ | -------------------------------------- |
| Groups inside one database (system column on project, linker scoped by group) | One file, cross-system view possible | Every query and the linker need a scope filter; a missed filter leaks links across systems | Isolation by construction is safer     |
| Separate `serve` per folder (no change)                                       | No work                              | Several ports and tokens; no overview                                                      | Poor UX, the problem the user reported |

## Consequences

- Positive: isolation is structural; existing workspaces keep working; the CLI's folder-based model is unchanged.
- Negative: no cross-workspace search. A repo added to two workspaces is indexed twice.
- Risks: registry pointing at deleted folders -> shown as "missing", removable from UI. Concurrent CLI and daemon writes to one DB -> SQLite WAL + short transactions (unchanged from Phase 1).

## Dependencies

ADR-0002 (node:sqlite), ADR-0003 (per-file facts).
