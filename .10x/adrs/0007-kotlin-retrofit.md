# ADR-0007: Kotlin and Retrofit support for Android apps

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** android-retrofit
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Users want native Android apps on the map: which screens call which backend endpoints. Most modern Android apps are Kotlin and call HTTP through Retrofit interfaces (`@GET("api/orders/{id}") suspend fun getOrder(...)`). Kotlin does not import names from the same package, so the import-based symbol resolution used for TypeScript cannot follow `api.getOrder(id)` from a repository class to the interface.

## Decision

- Add `kotlin` as a source language (tree-sitter-kotlin from tree-sitter-wasms, `.kt` files).
- `plugin-lang-kotlin` declares classes, functions (`Class.method`) and `@Composable` functions as components; it emits call references for `f()` and `x.f()`.
- `plugin-fw-retrofit` turns each annotated Retrofit interface method into an HTTP call reference whose source node is the method itself. Path templates `{id}` stay as parameters; same-file `const val` constants are read.
- `SymbolReference.scope = 'project'`: when the name is not declared in the same file, the linker links it to the single callable of that name in the project. Two or more candidates, or none, produce no edge. A wrong link costs more trust than a missing one.
- Detector: `build.gradle(.kts)` with `com.android` gives `android-app`; a `retrofit` dependency adds `retrofit-client`.

## Alternatives Considered

| Alternative                                            | Pros              | Cons                                                    | Why Not                                                          |
| ------------------------------------------------------ | ----------------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| Full Kotlin type resolution (receiver types, packages) | Exact links       | Large: needs a type checker, Gradle source sets         | Out of scope for a first slice; unique-name gets most real calls |
| Only Retrofit endpoints, no call graph                 | Small             | Map shows an API interface but not which screens use it | Loses the main question users ask                                |
| Java + Kotlin together                                 | Covers older apps | Twice the work                                          | Deferred; the user chose Kotlin + Retrofit                       |

## Consequences

### Positive

- Android screens and view models appear on the map and link to Express/FastAPI endpoints.
### Negative

- Calls through common names declared twice (e.g. two `load()` methods) are not linked.
- Path prefixes set in `baseUrl(...)` are not applied; such links can match with lower confidence.
### Risks

- Unique-name matching could link a call on a library object to a project function with the same name. Mitigation: only for Kotlin refs, and only when the callee name is declared exactly once.

## Dependencies

- ADR-0003 (per-file facts), ADR-0004 (HTTP matching).
