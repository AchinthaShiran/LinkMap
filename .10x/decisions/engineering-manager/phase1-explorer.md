# EM — phase1-explorer

| #   | Task                                                            | Status |
| --- | --------------------------------------------------------------- | ------ |
| 1   | Monorepo, tooling, ADRs                                         | done   |
| 2   | Domain model + ports                                            | done   |
| 3   | SQLite graph store                                              | done   |
| 4   | Plugin SDK + TS/React/Express extractors                        | done   |
| 5   | Fixture system: React web + Express api, labeled expected links | todo   |
| 6   | Indexer (discovery, walk, incremental)                          | todo   |
| 7   | Linker: symbols + HTTP (ADR-0004)                               | todo   |
| 8   | Graph engine: neighbors, upstream/downstream, path              | todo   |
| 9   | Golden-graph benchmark test (precision/recall)                  | todo   |
| 10  | CLI                                                             | todo   |
| 11  | Daemon (Fastify, token auth, loopback)                          | todo   |
| 12  | Web UI explorer (after frontend-design pass)                    | todo   |
| 13  | CI workflow                                                     | todo   |

Risk: graph UI is the largest unknown; keep CLI fully usable first so the core is validated independently.
