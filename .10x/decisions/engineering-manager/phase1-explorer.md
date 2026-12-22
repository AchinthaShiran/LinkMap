# EM — phase1-explorer

| #   | Task                                                              | Status                   |
| --- | ----------------------------------------------------------------- | ------------------------ |
| 1   | Monorepo, tooling, ADRs                                           | done                     |
| 2   | Domain model + ports                                              | done                     |
| 3   | SQLite graph store                                                | done                     |
| 4   | Plugin SDK + TS/React/Express extractors                          | done                     |
| 5   | Fixture system: React web + Express api, labeled expected links   | done                     |
| 6   | Indexer (discovery, walk, incremental)                            | done                     |
| 7   | Linker: symbols + HTTP (ADR-0004)                                 | done                     |
| 8   | Graph engine: traversal, path                                     | done                     |
| 9   | Golden-graph benchmark test                                       | done (shop fixture only) |
| 10  | CLI                                                               | done                     |
| 11  | Daemon (Fastify, token auth, loopback) + snippet secret redaction | done                     |
| 12  | Web UI explorer (frontend-design + unslop skills, user request)   | done                     |
| 13  | CI workflow                                                       | done                     |

Risk: graph UI is the largest unknown; the CLI validates the core independently.
