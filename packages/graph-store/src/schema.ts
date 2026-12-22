/**
 * Ordered migrations. Each entry moves the schema up one version (PRAGMA user_version).
 * Never edit a released migration: append a new one.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE workspace (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE project (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    root_path TEXT NOT NULL UNIQUE,
    types TEXT NOT NULL
  );

  CREATE TABLE file_state (
    project_id TEXT NOT NULL,
    path TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    indexed_at TEXT NOT NULL,
    PRIMARY KEY (project_id, path)
  );

  -- Nodes and local edges belong to the file that produced them (file_path),
  -- so re-indexing a file replaces exactly its own output.
  CREATE TABLE node (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    file_path TEXT,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    qualified_name TEXT NOT NULL,
    path TEXT,
    start_line INTEGER,
    end_line INTEGER,
    props TEXT NOT NULL
  );
  CREATE INDEX node_kind ON node(kind);
  CREATE INDEX node_file ON node(project_id, file_path);
  CREATE INDEX node_name ON node(name);

  -- origin: 'local' (from an extractor, owned by a file) or 'link' (from the linker).
  CREATE TABLE edge (
    id TEXT PRIMARY KEY,
    src TEXT NOT NULL,
    dst TEXT NOT NULL,
    kind TEXT NOT NULL,
    confidence TEXT NOT NULL,
    origin TEXT NOT NULL,
    project_id TEXT,
    file_path TEXT,
    props TEXT NOT NULL
  );
  CREATE INDEX edge_src ON edge(src, kind);
  CREATE INDEX edge_dst ON edge(dst, kind);
  CREATE INDEX edge_file ON edge(project_id, file_path);

  CREATE TABLE reference (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX reference_file ON reference(project_id, file_path);

  CREATE TABLE evidence (
    id TEXT PRIMARY KEY,
    edge_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX evidence_edge ON evidence(edge_id);

  CREATE TABLE link_candidate (
    reference_id TEXT NOT NULL,
    target_node_id TEXT NOT NULL,
    score REAL NOT NULL,
    rationale TEXT NOT NULL,
    PRIMARY KEY (reference_id, target_node_id)
  );

  CREATE TABLE unresolved (reference_id TEXT PRIMARY KEY);

  -- User decisions are keyed by stable reference id and survive re-indexing.
  CREATE TABLE decision (
    reference_id TEXT PRIMARY KEY,
    target_node_id TEXT,
    decided_at TEXT NOT NULL
  );

  CREATE VIRTUAL TABLE node_fts USING fts5(
    id UNINDEXED, name, qualified_name, path, tokenize = 'unicode61 tokenchars ''_'''
  );
  `,
  `
  -- Linker-derived node data (e.g. composed endpoint paths), rebuilt on every link.
  CREATE TABLE node_derived (
    node_id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  `,
  `
  -- External hosts the user chose to ignore; their calls are neither linked nor reviewed.
  CREATE TABLE ignored_host (host TEXT PRIMARY KEY, ignored_at TEXT NOT NULL);
  `,
  `
  -- A model's pick for an uncertain call (AI link check); survives re-indexing like decisions.
  CREATE TABLE ai_suggestion (
    reference_id TEXT PRIMARY KEY,
    target_node_id TEXT,
    confidence TEXT NOT NULL,
    reason TEXT NOT NULL,
    model TEXT NOT NULL,
    producer TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  -- Tokens spent on AI link checks, per month, for the monthly cap.
  CREATE TABLE ai_usage (
    month TEXT PRIMARY KEY,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    calls INTEGER NOT NULL
  );
  `,
  `
  -- Agent actions waiting for a person's approval (file edits, link decisions).
  CREATE TABLE pending_action (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  `
  -- Search also matches doc comments and docstrings (props.doc), weighted below names.
  DROP TABLE node_fts;
  CREATE VIRTUAL TABLE node_fts USING fts5(
    id UNINDEXED, name, qualified_name, path, doc, tokenize = 'unicode61 tokenchars ''_'''
  );
  INSERT INTO node_fts (id, name, qualified_name, path, doc)
    SELECT id, name, qualified_name, COALESCE(path, ''), COALESCE(json_extract(props, '$.doc'), '')
    FROM node;
  `,
];
