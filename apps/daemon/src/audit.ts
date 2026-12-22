import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { redactSecrets } from '@linkmap/memory';

/** Who did something: the signed-in owner, an agent over MCP, LinkMap's own AI check, or LinkMap. */
export type AuditActorKind = 'owner' | 'agent' | 'ai' | 'system';

export interface AuditEntry {
  id: number;
  at: string;
  actorKind: AuditActorKind;
  actor: string;
  action: string;
  workspace: string | null;
  target: string | null;
  ok: boolean;
  detail: Record<string, unknown> | null;
}

export type AuditInput = Omit<AuditEntry, 'id' | 'at' | 'ok'> & { ok?: boolean };

export interface AuditQuery {
  limit?: number;
  /** Entries older than this id, for paging. */
  before?: number;
  actorKind?: AuditActorKind;
  /** Matches the action's start, e.g. "auth." or "mcp.read". */
  action?: string;
  workspace?: string;
  /** Highest limit allowed; exports raise it. */
  max?: number;
}

export const DEFAULT_RETENTION_DAYS = 90;
export const RETENTION_CHOICES = [30, 90, 365, 0] as const;
const SECRET_KEYS = /pass(word)?|secret|token|key|authorization|cookie|credential/i;
const MAX_TEXT = 500;

/** Removes secrets and trims long text so the trail never stores what it should not. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '…';
  if (typeof value === 'string') {
    const text = redactSecrets(value);
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.test(k) ? '[hidden]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * The audit trail: one SQLite file in the LinkMap home, shared by `linkmap serve` and
 * `linkmap mcp`. Entries are never edited. They are deleted only when older than the
 * retention period the owner chose (default 90 days; "forever" keeps everything).
 */
export class AuditLog {
  private readonly db: DatabaseSync;

  constructor(home: string, file = join(home, 'audit.db')) {
    mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        actor_kind TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        workspace TEXT,
        target TEXT,
        ok INTEGER NOT NULL,
        detail TEXT
      );
      CREATE INDEX IF NOT EXISTS audit_action ON audit(action);
      CREATE INDEX IF NOT EXISTS audit_workspace ON audit(workspace, id);
      CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
      CREATE TABLE IF NOT EXISTS audit_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  }

  /** Days entries are kept; 0 keeps them forever. Default 90. */
  retentionDays(): number {
    const row = this.db
      .prepare("SELECT value FROM audit_meta WHERE key = 'retention_days'")
      .get() as { value: string } | undefined;
    return row ? Number(row.value) : DEFAULT_RETENTION_DAYS;
  }

  setRetentionDays(days: number): void {
    this.db
      .prepare(
        "INSERT INTO audit_meta (key, value) VALUES ('retention_days', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(String(days));
  }

  /** Deletes entries older than the retention period; returns how many went. */
  prune(now = new Date()): number {
    const days = this.retentionDays();
    if (days <= 0) return 0;
    const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
    const result = this.db.prepare('DELETE FROM audit WHERE at < ?').run(cutoff);
    return Number(result.changes);
  }

  count(): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM audit').get() as { n: number }).n);
  }

  record(entry: AuditInput): void {
    try {
      this.db
        .prepare(
          'INSERT INTO audit (at, actor_kind, actor, action, workspace, target, ok, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          new Date().toISOString(),
          entry.actorKind,
          entry.actor,
          entry.action,
          entry.workspace,
          entry.target,
          entry.ok === false ? 0 : 1,
          entry.detail ? JSON.stringify(redact(entry.detail)) : null,
        );
    } catch {
      // The trail must never break the action it describes.
    }
  }

  list(query: AuditQuery = {}): AuditEntry[] {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (query.before) {
      where.push('id < ?');
      args.push(query.before);
    }
    if (query.actorKind) {
      where.push('actor_kind = ?');
      args.push(query.actorKind);
    }
    if (query.action) {
      where.push("action LIKE ? ESCAPE '\\'");
      args.push(`${query.action.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
    if (query.workspace) {
      where.push('workspace = ?');
      args.push(query.workspace);
    }
    const limit = Math.min(Math.max(query.limit ?? 100, 1), query.max ?? 500);
    const rows = this.db
      .prepare(
        `SELECT * FROM audit ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${limit}`,
      )
      .all(...args) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: Number(r.id),
      at: String(r.at),
      actorKind: r.actor_kind as AuditActorKind,
      actor: String(r.actor),
      action: String(r.action),
      workspace: (r.workspace as string | null) ?? null,
      target: (r.target as string | null) ?? null,
      ok: Number(r.ok) === 1,
      detail: r.detail ? (JSON.parse(String(r.detail)) as Record<string, unknown>) : null,
    }));
  }

  close(): void {
    this.db.close();
  }
}

/** Records one MCP tool call: reads as mcp.read.<tool>, changes as mcp.change.<tool>. */
export function auditToolCall(
  audit: AuditLog | undefined,
  call: {
    tool: string;
    readOnly: boolean;
    args: Record<string, unknown>;
    ok: boolean;
    error?: string;
  },
  actor: string,
  actorKind: AuditActorKind = 'agent',
  workspace?: string,
): void {
  if (!audit) return;
  const ws = typeof call.args.workspace === 'string' ? call.args.workspace : (workspace ?? null);
  const target = ['reference', 'node', 'path', 'from']
    .map((k) => call.args[k])
    .find((v) => typeof v === 'string');
  audit.record({
    actorKind,
    actor,
    action: `mcp.${call.readOnly ? 'read' : 'change'}.${call.tool}`,
    workspace: ws,
    target: (target as string | undefined) ?? null,
    ok: call.ok,
    detail: { args: call.args, ...(call.error ? { error: call.error } : {}) },
  });
}

/** CSV for spreadsheets: one row per entry, details as JSON in the last column. */
export function toCsv(entries: AuditEntry[]): string {
  const cell = (v: unknown) => {
    const text = v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
    // Leading =, +, - or @ would run as a formula in a spreadsheet.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = 'id,time,actor_kind,actor,action,workspace,target,ok,detail';
  const rows = entries.map((e) =>
    [e.id, e.at, e.actorKind, e.actor, e.action, e.workspace, e.target, e.ok, e.detail]
      .map(cell)
      .join(','),
  );
  return `${[head, ...rows].join('\r\n')}\r\n`;
}
