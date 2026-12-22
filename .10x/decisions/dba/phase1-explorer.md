# DBA — phase1-explorer

- Tables: workspace, project, file_state, node, edge (origin local|link), reference, evidence, link_candidate, unresolved, decision, node_fts (FTS5).
- Indexes: edge(src,kind), edge(dst,kind), node(kind), node(project,file), node(name).
- Decisions keyed by stable reference id -> survive rebuilds.
- Pending: derived node data (composed endpoint paths) needs a table replaced by the linker (migration 2).
