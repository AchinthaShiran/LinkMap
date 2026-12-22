# Senior Engineer — phase1-explorer

- Indexer: walk with `ignore` + .gitignore, skip node_modules/dist/build; compare content hashes from `file_state`; remove facts for deleted files.
- Linker symbols: resolve `importedFrom` relative paths with .ts/.tsx/.js/.jsx and index.* fallbacks; then same-file; else drop silently (library calls are not "unresolved").
- Linker HTTP: compose express mounts recursively; store composed full path as derived data, not in per-file facts.
- Tricky: mounts of routers defined in the same file; default vs named exports; `module.exports = router`.
