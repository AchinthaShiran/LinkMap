# Architect — phase1-explorer

Pipeline: discover projects -> extract facts per file (plugins) -> link workspace -> query.

| Component    | Responsibility                                            | Status |
| ------------ | --------------------------------------------------------- | ------ |
| domain       | model, facts, GraphRepository port                        | built  |
| graph-store  | SQLite adapter, FTS, migrations 1–2                       | built  |
| plugin-sdk   | plugin API, FactsBuilder, string folding, runner          | built  |
| plugins      | lang-typescript, fw-react, fw-express                     | built  |
| indexer      | discovery, .gitignore walk, fingerprint skip              | built  |
| linker       | symbols, express path composition, HTTP scoring           | built  |
| graph-engine | traverse, findPath                                        | built  |
| cli          | init/add/scan/search/show/trace/impact/review/link/reject | built  |
| daemon + web | Fastify API, React explorer                               | next   |

Failure modes: a file that fails to parse is recorded and skipped. Linker output is rebuildable at any time.
