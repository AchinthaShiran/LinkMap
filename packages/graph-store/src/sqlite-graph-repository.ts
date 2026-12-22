import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
  type AiSuggestion,
  type AiUsage,
  type Confidence,
  type Direction,
  type EdgeKind,
  type Evidence,
  type FileFacts,
  type GraphEdge,
  type GraphNode,
  type GraphRepository,
  type GraphStats,
  type LinkCandidate,
  type LinkResult,
  type NodeQuery,
  type PendingAction,
  type Project,
  type Reference,
  stableId,
  type UserDecision,
  type Workspace,
} from '@linkmap/domain';
import { MIGRATIONS } from './schema.js';

type Row = Record<string, SQLInputValue>;

/** Nodes are always read with linker-derived props merged in. */
const NODE_SELECT =
  'SELECT node.*, node_derived.data AS derived FROM node LEFT JOIN node_derived ON node_derived.node_id = node.id';

/** GraphRepository backed by one SQLite file per workspace. Pass ':memory:' in tests. */
export class SqliteGraphRepository implements GraphRepository {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec(
      'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;',
    );
    this.migrate();
  }

  private migrate(): void {
    const current = Number((this.db.prepare('PRAGMA user_version').get() as Row).user_version);
    for (let v = current; v < MIGRATIONS.length; v++) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[v] as string);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  // ---- workspace and projects ----

  getWorkspace(): Workspace | undefined {
    const row = this.db.prepare('SELECT * FROM workspace LIMIT 1').get() as Row | undefined;
    return row
      ? { id: String(row.id), name: String(row.name), createdAt: String(row.created_at) }
      : undefined;
  }

  createWorkspace(name: string): Workspace {
    const existing = this.getWorkspace();
    if (existing) return existing;
    const ws: Workspace = {
      id: stableId('workspace', name, Date.now().toString()),
      name,
      createdAt: new Date().toISOString(),
    };
    this.db.prepare('INSERT INTO workspace VALUES (?, ?, ?)').run(ws.id, ws.name, ws.createdAt);
    return ws;
  }

  upsertProject(p: Project): void {
    this.db
      .prepare(
        `INSERT INTO project VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, root_path = excluded.root_path, types = excluded.types`,
      )
      .run(p.id, p.workspaceId, p.name, p.rootPath, JSON.stringify(p.types));
  }

  listProjects(): Project[] {
    return (this.db.prepare('SELECT * FROM project ORDER BY name').all() as Row[]).map(toProject);
  }

  getProject(id: string): Project | undefined {
    const row = this.db.prepare('SELECT * FROM project WHERE id = ?').get(id) as Row | undefined;
    return row ? toProject(row) : undefined;
  }

  removeProject(id: string): void {
    this.transaction(() => {
      for (const table of ['node', 'edge', 'reference', 'file_state']) {
        this.db.prepare(`DELETE FROM ${table} WHERE project_id = ?`).run(id);
      }
      this.db.prepare('DELETE FROM project WHERE id = ?').run(id);
      this.rebuildFts();
    });
  }

  // ---- per-file facts ----

  fileHashes(projectId: string): Map<string, string> {
    const rows = this.db
      .prepare('SELECT path, content_hash FROM file_state WHERE project_id = ?')
      .all(projectId) as Row[];
    return new Map(rows.map((r) => [String(r.path), String(r.content_hash)]));
  }

  replaceFileFacts(facts: FileFacts): void {
    this.transaction(() => {
      this.deleteFileRows(facts.projectId, facts.path);
      const insertNode = this.db.prepare(
        'INSERT OR REPLACE INTO node VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      const insertFts = this.db.prepare(
        'INSERT INTO node_fts (id, name, qualified_name, path, doc) VALUES (?, ?, ?, ?, ?)',
      );
      for (const n of facts.nodes) {
        insertNode.run(
          n.id,
          n.projectId,
          facts.path,
          n.kind,
          n.name,
          n.qualifiedName,
          n.location?.path ?? null,
          n.location?.startLine ?? null,
          n.location?.endLine ?? null,
          JSON.stringify(n.props),
        );
        insertFts.run(
          n.id,
          splitIdentifier(n.name),
          n.qualifiedName,
          n.location?.path ?? '',
          typeof n.props.doc === 'string' ? n.props.doc : '',
        );
      }
      const insertEdge = this.db.prepare(
        `INSERT OR IGNORE INTO edge VALUES (?, ?, ?, ?, 'detected', 'local', ?, ?, '{}')`,
      );
      for (const e of facts.localEdges) {
        insertEdge.run(
          stableId(e.kind, e.src, e.dst),
          e.src,
          e.dst,
          e.kind,
          facts.projectId,
          facts.path,
        );
      }
      const insertRef = this.db.prepare('INSERT OR REPLACE INTO reference VALUES (?, ?, ?, ?)');
      for (const r of facts.references) {
        insertRef.run(r.id, facts.projectId, facts.path, JSON.stringify(r));
      }
      this.db
        .prepare('INSERT OR REPLACE INTO file_state VALUES (?, ?, ?, ?)')
        .run(facts.projectId, facts.path, facts.contentHash, new Date().toISOString());
    });
  }

  removeFile(projectId: string, path: string): void {
    this.transaction(() => {
      this.deleteFileRows(projectId, path);
      this.db
        .prepare('DELETE FROM file_state WHERE project_id = ? AND path = ?')
        .run(projectId, path);
    });
  }

  private deleteFileRows(projectId: string, path: string): void {
    this.db
      .prepare(
        'DELETE FROM node_fts WHERE id IN (SELECT id FROM node WHERE project_id = ? AND file_path = ?)',
      )
      .run(projectId, path);
    for (const table of ['node', 'edge', 'reference']) {
      this.db
        .prepare(`DELETE FROM ${table} WHERE project_id = ? AND file_path = ?`)
        .run(projectId, path);
    }
  }

  private rebuildFts(): void {
    this.db.exec('DELETE FROM node_fts');
    const rows = this.db
      .prepare(
        "SELECT id, name, qualified_name, path, COALESCE(json_extract(props, '$.doc'), '') AS doc FROM node",
      )
      .all() as Row[];
    const insert = this.db.prepare(
      'INSERT INTO node_fts (id, name, qualified_name, path, doc) VALUES (?, ?, ?, ?, ?)',
    );
    for (const r of rows)
      insert.run(
        r.id ?? null,
        splitIdentifier(String(r.name)),
        r.qualified_name ?? null,
        r.path ?? '',
        r.doc ?? '',
      );
  }

  // ---- linking ----

  allReferences(): Reference[] {
    return (this.db.prepare('SELECT data FROM reference').all() as Row[]).map(
      (r) => JSON.parse(String(r.data)) as Reference,
    );
  }

  replaceLinks(links: LinkResult): void {
    this.transaction(() => {
      this.db.exec(
        "DELETE FROM evidence; DELETE FROM link_candidate; DELETE FROM unresolved; DELETE FROM node_derived; DELETE FROM edge WHERE origin = 'link';",
      );
      const insertEdge = this.db.prepare(
        `INSERT OR REPLACE INTO edge VALUES (?, ?, ?, ?, ?, 'link', NULL, NULL, ?)`,
      );
      for (const e of links.edges) {
        insertEdge.run(e.id, e.src, e.dst, e.kind, e.confidence, JSON.stringify(e.props));
      }
      const insertEvidence = this.db.prepare('INSERT OR REPLACE INTO evidence VALUES (?, ?, ?)');
      for (const ev of links.evidence) insertEvidence.run(ev.id, ev.edgeId, JSON.stringify(ev));
      const insertCandidate = this.db.prepare(
        'INSERT OR REPLACE INTO link_candidate VALUES (?, ?, ?, ?)',
      );
      for (const c of links.candidates) {
        insertCandidate.run(c.referenceId, c.targetNodeId, c.score, c.rationale);
      }
      const insertUnresolved = this.db.prepare('INSERT OR IGNORE INTO unresolved VALUES (?)');
      for (const id of links.unresolvedReferenceIds) insertUnresolved.run(id);
      const insertDerived = this.db.prepare('INSERT OR REPLACE INTO node_derived VALUES (?, ?)');
      for (const d of links.derivedProps) insertDerived.run(d.nodeId, JSON.stringify(d.props));
    });
  }

  // ---- queries ----

  getNode(id: string): GraphNode | undefined {
    const row = this.db.prepare(`${NODE_SELECT} WHERE node.id = ?`).get(id) as Row | undefined;
    return row ? toNode(row) : undefined;
  }

  findNodes(q: NodeQuery): GraphNode[] {
    const where: string[] = [];
    const args: SQLInputValue[] = [];
    if (q.kind) {
      where.push('node.kind = ?');
      args.push(q.kind);
    }
    if (q.projectId) {
      where.push('node.project_id = ?');
      args.push(q.projectId);
    }
    if (q.name) {
      where.push('node.name = ?');
      args.push(q.name);
    }
    const sql = `${NODE_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY node.qualified_name LIMIT ?`;
    return (this.db.prepare(sql).all(...args, q.limit ?? -1) as Row[]).map(toNode);
  }

  searchNodes(text: string, limit: number): GraphNode[] {
    const terms = text
      .split(/[^\p{L}\p{N}_]+/u)
      .filter(Boolean)
      .map((t) => `"${t.replaceAll('"', '')}"*`);
    if (terms.length === 0) return [];
    const rows = this.db
      .prepare(
        `${NODE_SELECT} JOIN node_fts ON node.id = node_fts.id
         WHERE node_fts MATCH ? ORDER BY bm25(node_fts, 0, 5, 2, 1, 0.5) LIMIT ?`,
      )
      .all(terms.join(' OR '), limit) as Row[];
    return rows.map(toNode);
  }

  edgesOf(nodeId: string, direction: Direction, kinds?: EdgeKind[]): GraphEdge[] {
    const column = direction === 'out' ? 'src' : 'dst';
    const kindFilter = kinds?.length ? `AND kind IN (${kinds.map(() => '?').join(',')})` : '';
    const rows = this.db
      .prepare(`SELECT * FROM edge WHERE ${column} = ? ${kindFilter}`)
      .all(nodeId, ...(kinds ?? [])) as Row[];
    return rows.map(toEdge);
  }

  evidenceFor(edgeId: string): Evidence[] {
    return (
      this.db.prepare('SELECT data FROM evidence WHERE edge_id = ?').all(edgeId) as Row[]
    ).map((r) => JSON.parse(String(r.data)) as Evidence);
  }

  candidatesFor(referenceId: string): LinkCandidate[] {
    const rows = this.db
      .prepare('SELECT * FROM link_candidate WHERE reference_id = ? ORDER BY score DESC')
      .all(referenceId) as Row[];
    return rows.map((r) => ({
      referenceId: String(r.reference_id),
      targetNodeId: String(r.target_node_id),
      score: Number(r.score),
      rationale: String(r.rationale),
    }));
  }

  unresolvedReferences(): Reference[] {
    return (
      this.db
        .prepare(
          'SELECT reference.data FROM unresolved JOIN reference ON reference.id = unresolved.reference_id',
        )
        .all() as Row[]
    ).map((r) => JSON.parse(String(r.data)) as Reference);
  }

  saveDecision(d: UserDecision): void {
    this.db
      .prepare('INSERT OR REPLACE INTO decision VALUES (?, ?, ?)')
      .run(d.referenceId, d.targetNodeId, d.decidedAt);
  }

  decisions(): Map<string, UserDecision> {
    const rows = this.db.prepare('SELECT * FROM decision').all() as Row[];
    return new Map(
      rows.map((r) => [
        String(r.reference_id),
        {
          referenceId: String(r.reference_id),
          targetNodeId: r.target_node_id === null ? null : String(r.target_node_id),
          decidedAt: String(r.decided_at),
        },
      ]),
    );
  }

  saveAiSuggestions(suggestions: readonly AiSuggestion[]): void {
    const insert = this.db.prepare(
      'INSERT OR REPLACE INTO ai_suggestion VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const s of suggestions) {
      insert.run(
        s.referenceId,
        s.targetNodeId,
        s.confidence,
        s.reason,
        s.model,
        s.producer,
        s.inputHash,
        s.createdAt,
      );
    }
  }

  aiSuggestions(): Map<string, AiSuggestion> {
    const rows = this.db.prepare('SELECT * FROM ai_suggestion').all() as Row[];
    return new Map(
      rows.map((r) => [
        String(r.reference_id),
        {
          referenceId: String(r.reference_id),
          targetNodeId: r.target_node_id === null ? null : String(r.target_node_id),
          confidence: String(r.confidence) as AiSuggestion['confidence'],
          reason: String(r.reason),
          model: String(r.model),
          producer: String(r.producer) as AiSuggestion['producer'],
          inputHash: String(r.input_hash),
          createdAt: String(r.created_at),
        },
      ]),
    );
  }

  addAiUsage(u: AiUsage): void {
    this.db
      .prepare(
        `INSERT INTO ai_usage VALUES (?, ?, ?, ?) ON CONFLICT(month) DO UPDATE SET
           input_tokens = input_tokens + excluded.input_tokens,
           output_tokens = output_tokens + excluded.output_tokens,
           calls = calls + excluded.calls`,
      )
      .run(u.month, u.inputTokens, u.outputTokens, u.calls);
  }

  aiUsage(month: string): AiUsage {
    const r = this.db.prepare('SELECT * FROM ai_usage WHERE month = ?').get(month) as
      | Row
      | undefined;
    return {
      month,
      inputTokens: Number(r?.input_tokens ?? 0),
      outputTokens: Number(r?.output_tokens ?? 0),
      calls: Number(r?.calls ?? 0),
    };
  }

  pendingActions(): PendingAction[] {
    return (this.db.prepare('SELECT * FROM pending_action ORDER BY created_at').all() as Row[]).map(
      (r) => ({
        id: String(r.id),
        kind: String(r.kind) as PendingAction['kind'],
        summary: String(r.summary),
        payload: JSON.parse(String(r.payload)) as Record<string, unknown>,
        requestedBy: String(r.requested_by),
        createdAt: String(r.created_at),
      }),
    );
  }

  addPendingAction(a: PendingAction): void {
    this.db
      .prepare('INSERT INTO pending_action VALUES (?, ?, ?, ?, ?, ?)')
      .run(a.id, a.kind, a.summary, JSON.stringify(a.payload), a.requestedBy, a.createdAt);
  }

  takePendingAction(id: string): PendingAction | undefined {
    const found = this.pendingActions().find((a) => a.id === id);
    if (found) this.db.prepare('DELETE FROM pending_action WHERE id = ?').run(id);
    return found;
  }

  ignoredHosts(): string[] {
    return (this.db.prepare('SELECT host FROM ignored_host ORDER BY host').all() as Row[]).map(
      (r) => String(r.host),
    );
  }

  setHostIgnored(host: string, ignored: boolean): void {
    const key = host.toLowerCase();
    if (ignored) {
      this.db
        .prepare('INSERT OR REPLACE INTO ignored_host VALUES (?, ?)')
        .run(key, new Date().toISOString());
    } else {
      this.db.prepare('DELETE FROM ignored_host WHERE host = ?').run(key);
    }
  }

  stats(): GraphStats {
    const count = (sql: string) => Number((this.db.prepare(sql).get() as Row).n);
    const byConfidence: Partial<Record<Confidence, number>> = {};
    for (const r of this.db
      .prepare(
        "SELECT confidence, COUNT(*) AS n FROM edge WHERE origin = 'link' GROUP BY confidence",
      )
      .all() as Row[]) {
      byConfidence[String(r.confidence) as Confidence] = Number(r.n);
    }
    return {
      projects: count('SELECT COUNT(*) AS n FROM project'),
      files: count('SELECT COUNT(*) AS n FROM file_state'),
      nodes: count('SELECT COUNT(*) AS n FROM node'),
      edges: count('SELECT COUNT(*) AS n FROM edge'),
      byConfidence,
      crossProject: count(
        "SELECT COUNT(*) AS n FROM edge e JOIN node a ON a.id = e.src JOIN node b ON b.id = e.dst WHERE e.origin = 'link' AND a.project_id <> b.project_id",
      ),
      unresolved: count('SELECT COUNT(*) AS n FROM unresolved'),
      ...lastIndexed(this.db),
    };
  }

  changeMark(): string {
    // data_version moves on commits by other connections; total_changes() counts this one's.
    const other = this.db.prepare('PRAGMA data_version').get() as { data_version: number };
    const own = this.db.prepare('SELECT total_changes() AS n').get() as { n: number };
    return `${other.data_version}:${own.n}`;
  }

  close(): void {
    this.db.close();
  }
}

function lastIndexed(db: DatabaseSync): { lastIndexedAt?: string } {
  const row = db.prepare('SELECT MAX(indexed_at) AS t FROM file_state').get() as Row;
  return row.t ? { lastIndexedAt: String(row.t) } : {};
}

/** "createOrder" -> "createOrder create Order" so FTS matches on word parts too. */
function splitIdentifier(name: string): string {
  const parts = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_\-./]+/);
  return [name, ...parts].join(' ');
}

function toProject(r: Row): Project {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    name: String(r.name),
    rootPath: String(r.root_path),
    types: JSON.parse(String(r.types)) as string[],
  };
}

function toNode(r: Row): GraphNode {
  const node: GraphNode = {
    id: String(r.id),
    projectId: String(r.project_id),
    kind: String(r.kind) as GraphNode['kind'],
    name: String(r.name),
    qualifiedName: String(r.qualified_name),
    props: {
      ...(JSON.parse(String(r.props)) as Record<string, unknown>),
      ...(r.derived ? (JSON.parse(String(r.derived)) as Record<string, unknown>) : {}),
    },
  };
  if (r.path !== null) {
    node.location = {
      projectId: node.projectId,
      path: String(r.path),
      startLine: Number(r.start_line),
      endLine: Number(r.end_line),
    };
  }
  return node;
}

function toEdge(r: Row): GraphEdge {
  return {
    id: String(r.id),
    src: String(r.src),
    dst: String(r.dst),
    kind: String(r.kind) as EdgeKind,
    confidence: String(r.confidence) as Confidence,
    props: JSON.parse(String(r.props)) as Record<string, unknown>,
  };
}
