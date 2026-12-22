# SDE — android-retrofit

Built (branch feat/android):

- plugin-sdk: `kotlin` language (.kt), kt-eval (string templates, const val, annotations); `androidTest/` counts as a test path.
- plugin-lang-kotlin: classes, objects, functions (`Class.method`), `@Composable` -> component; call refs with `scope: 'project'` and a `receiverType` hint from declared parameter/property types.
- plugin-fw-retrofit: androidDetector (Gradle files in root and one level down, version catalog); `@GET/@POST/@PUT/@PATCH/@DELETE/@HEAD/@OPTIONS` and `@HTTP(method, path)` become HTTP calls from the interface method. `@Url` methods are skipped.
- Linker: NodeIndex.uniqueCallable(project, name, ownerType) — single candidate, or the single one declared on the receiver's type.
- Indexer skips `.gradle` and `.idea`.
- Daemon: GET /w/:ws/links?from&to. Web: LinksPanel opened from the overview line; short paths on the map; focus views fit the neighbourhood.
- Fixture: fixtures/android (6/6 HTTP links to fixtures/shop/api, 11 call edges, 1 external unresolved, test interface ignored).

Deviation from ADR-0007: added the receiver-type hint, because same-named methods (ShopApi.cancelOrder vs OrdersViewModel.cancelOrder) are common in Android layering.
Tech debt: no Java, Ktor or OkHttp; baseUrl path prefixes not applied.
