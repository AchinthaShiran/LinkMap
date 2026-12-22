# ADR-0008: Java, plain JVM HTTP clients and Retrofit base paths

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** jvm-http
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

ADR-0007 covered Kotlin + Retrofit. Real apps also call HTTP directly: SpendWise (Android, Kotlin) uses `HttpURLConnection` with a base URL injected at runtime and a companion-object path constant, so it showed no links. Java apps, OkHttp and Ktor were not read, and Retrofit paths relative to a `baseUrl("https://host/api/v1/")` were matched without the `/api/v1` prefix.

## Decision

- Add `java` as a source language and `plugin-lang-java` (types, methods, calls with receiver-type hints, as for Kotlin).
- Add a shared JVM URL evaluator to the SDK (`jvm-eval`): string templates, `+`, constants and properties in the file (two passes, so companion objects work), and `trimEnd`-style calls. An unknown leading value becomes `baseHint`, as in the React plugin.
- Add `plugin-fw-jvm-http` for `URL(x).openConnection()` (method from `requestMethod`/`setRequestMethod` in the same function), OkHttp `Request.Builder().url(x).post(...)`, and Ktor `client.get/post/.../request`.
- Retrofit reads Java too. Paths without a leading slash are marked relative; `.baseUrl(...)` literals record their path on the file node; the linker prefixes relative paths when the project has exactly one base path.
- The detector reports `jvm` for any Gradle or Maven project (was `kotlin`).

## Alternatives Considered

| Alternative                                                 | Pros                  | Cons                                                                                | Why Not                                                          |
| ----------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Resolve `BuildConfig` fields from Gradle `buildConfigField` | Would know the host   | Values differ per build type and local.properties; hosts rarely matter for matching | Base hint is enough to match paths                               |
| Ktor/OkHttp only when imported                              | Fewer false positives | Imports are often wildcard or aliased                                               | Receiver checks (HttpClient type, `Request.Builder`) are tighter |

## Consequences

- Positive: SpendWise links to the SkillUp backend; Java/OkHttp/Ktor apps appear on the map.
- Negative: methods passed as variables (`request(url, "GET")`) default to GET.
- Risks: Ktor-style calls on objects named `client` that are not HTTP clients. Mitigation: the first argument must evaluate to a URL with a known path.
