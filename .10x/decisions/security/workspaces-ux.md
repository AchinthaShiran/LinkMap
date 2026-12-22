# Security — workspaces-ux

- New /folders and /folders/inspect list directory names only (no file contents), behind the same token, Host and Origin guard, loopback only.
- Workspace removal deletes files only for managed workspaces (path must be inside ~/.linkmap/workspaces, cross-drive paths rejected). Repositories are never deleted.
- New workspaces write .linkmap/.gitignore with `*` so stores holding code excerpts are not committed.
- Workspace ids are resolved through the registry; unknown ids return 404, a missing folder returns 410.
- CSP unchanged (no unsafe-eval added).
