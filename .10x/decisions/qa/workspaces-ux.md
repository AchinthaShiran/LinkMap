# QA — workspaces-ux

- 112 unit/integration tests pass (registry, hub isolation, folders, ignored hosts, FastAPI, wrappers, golden chat).
- Golden benchmarks: shop 6/6 and chat 6/6 HTTP links, 0 extra.
- Acceptance on real SkillUp repos (read-only, temp registry): 15 detected, 0 inferred, 0 unresolved; every frontend /api/v1 path matched and hand-checked.
- Packaged CLI smoke test passes. Browser screenshots reviewed at 1440px and 420px (home, map, focus, review, picker).
- Known: one console CSP report from the layout library; no functional impact.
