# Architect — phase1-explorer

Pipeline: discover projects -> extract facts per file (plugins) -> link workspace -> query.

| Component                                     | Responsibility                                                  | Status    |
| --------------------------------------------- | --------------------------------------------------------------- | --------- |
| domain                                        | model, facts, GraphRepository port                              | built     |
| graph-store                                   | SQLite adapter, FTS search, migrations                          | built     |
| plugin-sdk                                    | plugin API, FactsBuilder, string folding, parse runner          | built     |
| plugins/lang-typescript, fw-react, fw-express | extractors                                                      | built     |
| indexer                                       | project discovery, gitignore-aware walk, hash skip, write facts | next      |
| linker                                        | symbol resolution in project; HTTP matching (ADR-0004)          | next      |
| graph-engine                                  | neighbors, upstream/downstream, path                            | next      |
| cli                                           | init/add/scan/search/show/trace/review                          | next      |
| daemon + web                                  | Fastify API, React explorer                                     | after CLI |

Failure modes: a file that fails to parse is recorded and skipped, never aborts the scan. Linker output is rebuildable at any time.
