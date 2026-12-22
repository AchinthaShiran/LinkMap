import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import {
  AddProjectBody,
  API_PREFIX,
  ApprovalBody,
  type ApprovalResult,
  CreateWorkspaceBody,
  type CrossLink,
  DecisionBody,
  type FolderInspection,
  type FolderListing,
  FolderQuery,
  GraphQuery,
  type GraphView,
  IgnoreHostBody,
  type ImpactResponse,
  LinksQuery,
  type NodeDetail,
  type ReviewItem,
  type ScanResponse,
  SearchQuery,
  TraceQuery,
  type TraceResponse,
  type WorkspaceResponse,
} from '@linkmap/api-contract';
import { SettingsStore } from '@linkmap/assistant';
import type { GraphNode, GraphRepository, PendingAction } from '@linkmap/domain';
import { findPath, traverse } from '@linkmap/graph-engine';
import { detectProjectTypes } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import { DETECTORS } from '@linkmap/workspaces';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError, type z } from 'zod';
import { AccountStore } from './account.js';
import { type AssistantOptions, registerAssistant } from './assistant.js';
import { type AuditActorKind, AuditLog, RETENTION_CHOICES, toCsv } from './audit.js';
import { registerAuth } from './auth.js';
import { registerChanges } from './changes.js';
import { Conflict, NotFound } from './errors.js';
import { externalServices, withServices } from './external.js';
import { listFolders } from './folders.js';
import {
  type WorkspaceHandle,
  type WorkspaceHub,
  WorkspaceMissing,
  WorkspaceNotFound,
} from './hub.js';
import {
  registerHookRoutes,
  registerMemoryRoutes,
  registerPermissionRoutes,
} from './memory-routes.js';
import { scanWorkspace } from './scan.js';
import { callerOf, createGuard } from './security.js';
import { crossLinks, focusView, related, reviewItems, runApproved, systemView } from './views.js';
import { LiveWatcher } from './watch.js';

export interface DaemonOptions {
  hub: WorkspaceHub;
  token: string;
  /** Lasting key for MCP clients; opens /api/mcp only. */
  mcpKey?: string;
  /** The owner account; defaults to the one in the LinkMap home. */
  account?: AccountStore;
  /** The audit trail; defaults to the one in the LinkMap home. */
  audit?: AuditLog;
  /** Watch repositories and rescan on change, so maps stay current. Off by default (tests). */
  watch?: boolean;
  /** Built web UI to serve at /. Optional so the API can run alone (tests, dev). */
  webRoot?: string;
  /** Hosts accepted in the Host header, e.g. "127.0.0.1:4820". Set after listen. */
  allowedHosts?: string[];
  logger?: boolean;
  /** Assistant settings store and provider factory; defaults read LINKMAP_HOME and the environment. */
  assistant?: AssistantOptions;
}

export async function createServer(options: DaemonOptions): Promise<FastifyInstance> {
  const { hub } = options;
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 64 * 1024 });
  const allowedHosts = options.allowedHosts ?? [];
  const account = options.account ?? new AccountStore(hub.registry.home);
  const audit = options.audit ?? new AuditLog(hub.registry.home);
  if (!options.audit) app.addHook('onClose', async () => audit.close());
  const live = new LiveWatcher(hub, { audit, log: (m) => app.log.warn(m) });
  if (options.watch) {
    live.start();
    app.addHook('onClose', async () => live.stop());
  }

  app.addHook(
    'onRequest',
    createGuard({
      token: options.token,
      mcpKey: options.mcpKey,
      allowedHosts: () => allowedHosts,
      sessionUser: (cookie) => account.sessionUser(cookie),
    }),
  );
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    );
  });
  app.addHook('onClose', async () => hub.close());

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ZodError) {
      return reply
        .code(400)
        .send({ error: 'invalid_request', message: error.issues[0]?.message ?? 'Invalid request' });
    }
    if (error instanceof NotFound || error instanceof WorkspaceNotFound)
      return reply.code(404).send({ error: 'not_found', message: error.message });
    if (error instanceof WorkspaceMissing)
      return reply.code(410).send({ error: 'workspace_missing', message: error.message });
    if (error instanceof Conflict)
      return reply.code(409).send({ error: 'conflict', message: error.message });
    // Fastify and its plugins signal client errors (bad JSON, too large, forbidden path) with a 4xx statusCode.
    const status = (error as { statusCode?: number }).statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      return reply.code(status).send({ error: 'bad_request', message: (error as Error).message });
    }
    app.log.error(error);
    return reply
      .code(500)
      .send({ error: 'internal', message: 'Something went wrong. See the daemon log.' });
  });

  const settings = options.assistant?.settings ?? new SettingsStore(hub.registry.home);

  // ---- workspaces ----

  app.get(`${API_PREFIX}/workspaces`, async () => hub.summaries());

  app.post(`${API_PREFIX}/workspaces`, async (req, reply) => {
    const body = parse(CreateWorkspaceBody, req.body);
    const entry = hub.create(body.name);
    return reply.code(201).send(hub.summaries().find((w) => w.id === entry.id));
  });

  app.delete<{ Params: { ws: string } }>(`${API_PREFIX}/workspaces/:ws`, async (req, reply) => {
    const ws = hub.registry.get(req.params.ws);
    if (!ws) throw new NotFound('No such workspace');
    if (hub.get(ws.id).scanning) throw new Conflict('Wait for the scan to finish.');
    hub.remove(ws.id);
    return reply.code(204).send();
  });

  // ---- folders (for choosing repositories to add) ----

  app.get(`${API_PREFIX}/folders`, async (req): Promise<FolderListing> => {
    const q = parse(FolderQuery, req.query);
    return listFolders(q.path);
  });

  app.get(`${API_PREFIX}/folders/inspect`, async (req): Promise<FolderInspection> => {
    const q = parse(FolderQuery, req.query);
    if (!q.path) throw new NotFound('Choose a folder');
    const path = resolve(q.path);
    if (!existsSync(path)) throw new NotFound(`No such folder: ${path}`);
    return {
      path,
      name: basename(path),
      types: await detectProjectTypes(path, DETECTORS),
      isRepo: existsSync(join(path, '.git')),
    };
  });

  // ---- one workspace ----

  await app.register(
    async (scoped) => {
      const ws = (req: FastifyRequest): WorkspaceHandle =>
        hub.get((req.params as { ws: string }).ws);
      const nodeIn = (repo: GraphRepository, id: string): GraphNode => {
        const n = repo.getNode(id);
        if (!n) throw new NotFound(`No node with id ${id}`);
        return n;
      };

      scoped.get('/', async (req): Promise<WorkspaceResponse> => {
        const { entry, repo, scanning } = ws(req);
        return {
          id: entry.id,
          name: repo.getWorkspace()?.name ?? entry.name,
          ignoredHosts: repo.ignoredHosts(),
          projects: repo.listProjects(),
          stats: repo.stats(),
          scanning: scanning !== undefined,
          live: live.statusOf(entry.id),
        };
      });

      scoped.post('/projects', async (req, reply) => {
        const body = parse(AddProjectBody, req.body);
        const path = resolve(body.path);
        if (!existsSync(path)) throw new NotFound(`No such folder: ${path}`);
        const project = await ws(req).indexer.addProject(path);
        if (options.watch) live.refresh();
        return reply.code(201).send(project);
      });

      scoped.delete<{ Params: { ws: string; id: string } }>('/projects/:id', async (req, reply) => {
        const { repo } = ws(req);
        if (!repo.getProject(req.params.id)) throw new NotFound('No such project');
        repo.removeProject(req.params.id);
        if (options.watch) live.refresh();
        linkWorkspace(repo);
        return reply.code(204).send();
      });

      scoped.get<{ Params: { ws: string; id: string } }>('/projects/:id/nodes', async (req) => {
        const { repo } = ws(req);
        if (!repo.getProject(req.params.id)) throw new NotFound('No such project');
        return repo.findNodes({ projectId: req.params.id }).filter((n) => n.kind !== 'file');
      });

      scoped.post('/scan', async (req): Promise<ScanResponse> => {
        const handle = ws(req);
        if (handle.scanning) throw new Conflict('A scan is already running.');
        return scanWorkspace(handle);
      });

      scoped.get('/search', async (req) => {
        const q = parse(SearchQuery, req.query);
        return ws(req)
          .repo.searchNodes(q.q, q.limit)
          .filter((n) => n.kind !== 'file');
      });

      scoped.get<{ Params: { ws: string; id: string } }>(
        '/nodes/:id',
        async (req): Promise<NodeDetail> => {
          const { repo } = ws(req);
          const n = nodeIn(repo, req.params.id);
          return {
            node: n,
            project: repo.getProject(n.projectId),
            dependsOn: related(repo, n.id, 'out'),
            usedBy: related(repo, n.id, 'in'),
          };
        },
      );

      scoped.get<{ Params: { ws: string; id: string } }>(
        '/nodes/:id/impact',
        async (req): Promise<ImpactResponse> => {
          const { repo } = ws(req);
          const n = nodeIn(repo, req.params.id);
          const items = traverse(repo, n.id, 'in').map((r) => ({
            node: r.node,
            depth: r.depth,
            confidence: r.confidence,
          }));
          return { node: n, items };
        },
      );

      scoped.get('/trace', async (req): Promise<TraceResponse> => {
        const { repo } = ws(req);
        const q = parse(TraceQuery, req.query);
        nodeIn(repo, q.from);
        nodeIn(repo, q.to);
        return { steps: findPath(repo, q.from, q.to) ?? null };
      });

      scoped.get('/graph', async (req): Promise<GraphView> => {
        const { repo } = ws(req);
        const q = parse(GraphQuery, req.query);
        const view = q.focus ? focusView(repo, nodeIn(repo, q.focus), q.depth) : systemView(repo);
        return withServices(view, await externalServices(repo));
      });

      scoped.get('/links', async (req): Promise<CrossLink[]> => {
        const { repo } = ws(req);
        const q = parse(LinksQuery, req.query);
        return crossLinks(repo, q.from, q.to);
      });

      scoped.get('/external', async (req) => externalServices(ws(req).repo));

      scoped.get('/review', async (req): Promise<ReviewItem[]> => reviewItems(ws(req).repo));

      scoped.post('/decisions', async (req, reply) => {
        const { repo } = ws(req);
        const body = parse(DecisionBody, req.body);
        if (!repo.allReferences().some((r) => r.id === body.referenceId))
          throw new NotFound('No such reference');
        if (body.targetNodeId !== null) nodeIn(repo, body.targetNodeId);
        repo.saveDecision({ ...body, decidedAt: new Date().toISOString() });
        linkWorkspace(repo);
        return reply.code(204).send();
      });

      scoped.get(
        '/approvals',
        async (req): Promise<PendingAction[]> => ws(req).repo.pendingActions(),
      );

      scoped.post('/approvals/:id', async (req): Promise<ApprovalResult> => {
        const { repo } = ws(req);
        const body = parse(ApprovalBody, req.body);
        const action = repo.takePendingAction((req.params as { id: string }).id);
        if (!action) throw new NotFound('That request was already handled');
        if (!body.approve) return { message: `Declined: ${action.summary}.` };
        return { message: await runApproved(repo, action) };
      });

      registerMemoryRoutes(scoped, ws, settings);
      registerPermissionRoutes(scoped, ws, settings);

      scoped.post('/ignored-hosts', async (req, reply) => {
        const { repo } = ws(req);
        const body = parse(IgnoreHostBody, req.body);
        repo.setHostIgnored(body.host, body.ignored);
        linkWorkspace(repo);
        return reply.code(204).send();
      });
    },
    { prefix: `${API_PREFIX}/w/:ws` },
  );

  registerAuth(app, account, audit);
  registerHookRoutes(app, hub, settings);

  // Every change made through the API lands in the audit trail, with who made it.
  app.addHook('onResponse', async (req, reply) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    const route = req.routeOptions.url ?? req.url.split('?')[0] ?? '';
    if (!route.startsWith(API_PREFIX) || route.startsWith(`${API_PREFIX}/auth/`)) return;
    if (route === `${API_PREFIX}/mcp`) return; // Agent tool calls are recorded per tool.
    const caller = callerOf(req);
    const params = (req.params ?? {}) as Record<string, string>;
    const body = req.body && typeof req.body === 'object' ? req.body : null;
    audit.record({
      actorKind: caller?.kind ?? 'owner',
      actor: caller?.name ?? 'unknown',
      action: `${req.method} ${route.slice(API_PREFIX.length)}`,
      workspace: params.ws ?? null,
      target: params.ref ?? params.actionId ?? params.noteId ?? params.id ?? null,
      ok: reply.statusCode < 400,
      detail: { status: reply.statusCode, ...(body ? { body } : {}) },
    });
  });

  const auditQuery = (q: Record<string, string | undefined>) => {
    const kinds: AuditActorKind[] = ['owner', 'agent', 'ai', 'system'];
    return {
      before: q.before ? Number(q.before) : undefined,
      actorKind: kinds.find((k) => k === q.actor),
      action: q.action || undefined,
      workspace: q.workspace || undefined,
    };
  };

  app.get(`${API_PREFIX}/audit`, async (req) => {
    const q = req.query as Record<string, string | undefined>;
    return audit.list({ ...auditQuery(q), limit: q.limit ? Number(q.limit) : 100 });
  });

  // Up to 50,000 entries matching the same filters, as CSV or JSON, newest first.
  app.get(`${API_PREFIX}/audit/export`, async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const entries = audit.list({ ...auditQuery(q), limit: 50_000, max: 50_000 });
    const csv = q.format !== 'json';
    const day = new Date().toISOString().slice(0, 10);
    return reply
      .header('content-type', csv ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8')
      .header(
        'content-disposition',
        `attachment; filename="linkmap-audit-${day}.${csv ? 'csv' : 'json'}"`,
      )
      .send(csv ? toCsv(entries) : JSON.stringify(entries, null, 2));
  });

  app.get(`${API_PREFIX}/audit/settings`, async () => ({
    retentionDays: audit.retentionDays(),
    choices: RETENTION_CHOICES,
    entries: audit.count(),
  }));

  app.put(`${API_PREFIX}/audit/settings`, async (req, reply) => {
    const days = Number((req.body as { retentionDays?: unknown })?.retentionDays);
    if (!(RETENTION_CHOICES as readonly number[]).includes(days)) {
      return reply
        .code(400)
        .send({ error: 'invalid', message: 'Choose 30, 90 or 365 days, or 0 to keep everything.' });
    }
    audit.setRetentionDays(days);
    const removed = audit.prune();
    return { retentionDays: days, removed, entries: audit.count() };
  });

  // Old entries go on start and once a day after.
  audit.prune();
  const pruning = setInterval(() => audit.prune(), 86_400_000);
  pruning.unref();
  app.addHook('onClose', async () => clearInterval(pruning));

  await registerAssistant(app, hub, {
    ...options.assistant,
    settings,
    mcpKey: options.mcpKey,
    audit,
  });
  registerChanges(app, hub);

  // ---- web UI ----

  if (options.webRoot && existsSync(options.webRoot)) {
    await app.register(fastifyStatic, { root: options.webRoot, index: 'index.html' });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith('/api/')
        ? reply.code(404).send({ error: 'not_found', message: 'Unknown endpoint' })
        : reply.sendFile('index.html'),
    );
  }

  return app;
}

/** Lets the caller set the real port after listen() picks one. */
export function allowHostsFor(port: number): string[] {
  return [`127.0.0.1:${port}`, `localhost:${port}`];
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  return schema.parse(value);
}
