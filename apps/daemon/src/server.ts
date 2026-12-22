import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import {
  AddProjectBody,
  API_PREFIX,
  DecisionBody,
  GraphQuery,
  type GraphView,
  type ImpactResponse,
  type NodeDetail,
  type RelatedNode,
  type ReviewItem,
  type ScanResponse,
  SearchQuery,
  TraceQuery,
  type TraceResponse,
  type WorkspaceResponse,
} from '@linkmap/api-contract';
import type { Direction, GraphEdge, GraphNode, GraphRepository } from '@linkmap/domain';
import { DEPENDENCY_EDGES, findPath, traverse } from '@linkmap/graph-engine';
import type { Indexer } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError, type z } from 'zod';
import { createGuard } from './security.js';

export interface DaemonOptions {
  repository: GraphRepository;
  indexer: Indexer;
  token: string;
  /** Built web UI to serve at /. Optional so the API can run alone (tests, dev). */
  webRoot?: string;
  /** Hosts accepted in the Host header, e.g. "127.0.0.1:4820". Set after listen. */
  allowedHosts?: string[];
  logger?: boolean;
}

const MAX_VIEW_NODES = 300;

export async function createServer(options: DaemonOptions): Promise<FastifyInstance> {
  const { repository: repo, indexer } = options;
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 64 * 1024 });
  const allowedHosts = options.allowedHosts ?? [];

  app.addHook('onRequest', createGuard({ token: options.token, allowedHosts: () => allowedHosts }));
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    );
  });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ZodError) {
      return reply
        .code(400)
        .send({ error: 'invalid_request', message: error.issues[0]?.message ?? 'Invalid request' });
    }
    if (error instanceof NotFound)
      return reply.code(404).send({ error: 'not_found', message: error.message });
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

  let scanning: Promise<ScanResponse> | undefined;

  const node = (id: string): GraphNode => {
    const n = repo.getNode(id);
    if (!n) throw new NotFound(`No node with id ${id}`);
    return n;
  };

  // ---- workspace and projects ----

  app.get(
    `${API_PREFIX}/workspace`,
    async (): Promise<WorkspaceResponse> => ({
      name: repo.getWorkspace()?.name ?? 'workspace',
      projects: repo.listProjects(),
      stats: repo.stats(),
      scanning: scanning !== undefined,
    }),
  );

  app.post(`${API_PREFIX}/projects`, async (req, reply) => {
    const body = parse(AddProjectBody, req.body);
    const path = resolve(body.path);
    if (!existsSync(path)) throw new NotFound(`No such folder: ${path}`);
    const project = await indexer.addProject(path);
    return reply.code(201).send(project);
  });

  app.delete<{ Params: { id: string } }>(`${API_PREFIX}/projects/:id`, async (req, reply) => {
    if (!repo.getProject(req.params.id)) throw new NotFound('No such project');
    repo.removeProject(req.params.id);
    linkWorkspace(repo);
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string } }>(`${API_PREFIX}/projects/:id/nodes`, async (req) => {
    if (!repo.getProject(req.params.id)) throw new NotFound('No such project');
    return repo.findNodes({ projectId: req.params.id }).filter((n) => n.kind !== 'file');
  });

  app.post(`${API_PREFIX}/scan`, async (): Promise<ScanResponse> => {
    if (scanning) throw new Conflict('A scan is already running.');
    scanning = (async () => {
      const started = Date.now();
      const summary = await indexer.indexAll();
      linkWorkspace(repo);
      return { ...summary, durationMs: Date.now() - started };
    })();
    try {
      return await scanning;
    } finally {
      scanning = undefined;
    }
  });

  // ---- queries ----

  app.get(`${API_PREFIX}/search`, async (req) => {
    const q = parse(SearchQuery, req.query);
    return repo.searchNodes(q.q, q.limit).filter((n) => n.kind !== 'file');
  });

  app.get<{ Params: { id: string } }>(
    `${API_PREFIX}/nodes/:id`,
    async (req): Promise<NodeDetail> => {
      const n = node(req.params.id);
      return {
        node: n,
        project: repo.getProject(n.projectId),
        dependsOn: related(repo, n.id, 'out'),
        usedBy: related(repo, n.id, 'in'),
      };
    },
  );

  app.get<{ Params: { id: string } }>(
    `${API_PREFIX}/nodes/:id/impact`,
    async (req): Promise<ImpactResponse> => {
      const n = node(req.params.id);
      const items = traverse(repo, n.id, 'in').map((r) => ({
        node: r.node,
        depth: r.depth,
        confidence: r.confidence,
      }));
      return { node: n, items };
    },
  );

  app.get(`${API_PREFIX}/trace`, async (req): Promise<TraceResponse> => {
    const q = parse(TraceQuery, req.query);
    node(q.from);
    node(q.to);
    const steps = findPath(repo, q.from, q.to);
    return { steps: steps ?? null };
  });

  app.get(`${API_PREFIX}/graph`, async (req): Promise<GraphView> => {
    const q = parse(GraphQuery, req.query);
    return q.focus ? focusView(repo, node(q.focus), q.depth) : systemView(repo);
  });

  // ---- review ----

  app.get(`${API_PREFIX}/review`, async (): Promise<ReviewItem[]> => reviewItems(repo));

  app.post(`${API_PREFIX}/decisions`, async (req, reply) => {
    const body = parse(DecisionBody, req.body);
    if (!repo.allReferences().some((r) => r.id === body.referenceId))
      throw new NotFound('No such reference');
    if (body.targetNodeId !== null) node(body.targetNodeId);
    repo.saveDecision({ ...body, decidedAt: new Date().toISOString() });
    linkWorkspace(repo);
    return reply.code(204).send();
  });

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

function related(repo: GraphRepository, id: string, direction: Direction): RelatedNode[] {
  return repo
    .edgesOf(id, direction)
    .filter((e) => e.kind !== 'contains')
    .flatMap((edge) => {
      const other = repo.getNode(direction === 'out' ? edge.dst : edge.src);
      return other ? [{ edge, node: other, evidence: repo.evidenceFor(edge.id) }] : [];
    });
}

/** One node per project, edges summed between projects. */
function systemView(repo: GraphRepository): GraphView {
  const projects = repo.listProjects();
  const nodes: GraphNode[] = projects.map((p) => ({
    id: p.id,
    projectId: p.id,
    kind: 'project',
    name: p.name,
    qualifiedName: p.rootPath,
    props: { types: p.types },
  }));
  const counts = new Map<string, GraphEdge & { count: number }>();
  for (const n of repo.findNodes({})) {
    for (const e of repo.edgesOf(n.id, 'out', DEPENDENCY_EDGES)) {
      const target = repo.getNode(e.dst);
      if (!target || target.projectId === n.projectId) continue;
      const key = `${n.projectId}>${target.projectId}>${e.kind}`;
      const existing = counts.get(key);
      if (existing) existing.count++;
      else
        counts.set(key, {
          id: key,
          src: n.projectId,
          dst: target.projectId,
          kind: e.kind,
          confidence: e.confidence,
          props: {},
          count: 1,
        });
    }
  }
  return { nodes, edges: [...counts.values()] };
}

/** Neighbourhood of a node, both directions, without structural edges. */
function focusView(repo: GraphRepository, centre: GraphNode, depth: number): GraphView {
  const ids = new Set([centre.id]);
  for (const direction of ['out', 'in'] as const) {
    for (const r of traverse(repo, centre.id, direction, { maxDepth: depth })) {
      if (ids.size >= MAX_VIEW_NODES) break;
      ids.add(r.node.id);
    }
  }
  const nodes = [...ids].flatMap((id) => repo.getNode(id) ?? []);
  const edges = nodes.flatMap((n) =>
    repo.edgesOf(n.id, 'out', DEPENDENCY_EDGES).filter((e) => ids.has(e.dst)),
  );
  return { nodes, edges, focus: centre.id };
}

function reviewItems(repo: GraphRepository): ReviewItem[] {
  const items: ReviewItem[] = [];
  for (const ref of repo.unresolvedReferences()) {
    if (ref.type !== 'http') continue;
    items.push({
      referenceId: ref.id,
      status: 'unresolved',
      from: repo.getNode(ref.fromNodeId),
      ...(ref.method ? { method: ref.method } : {}),
      url: ref.url,
      location: ref.location,
      snippet: ref.snippet,
      candidates: [],
    });
  }
  const refs = new Map(repo.allReferences().map((r) => [r.id, r]));
  for (const n of repo.findNodes({})) {
    for (const edge of repo.edgesOf(n.id, 'out', ['http_calls'])) {
      if (edge.confidence !== 'inferred') continue;
      for (const ev of repo.evidenceFor(edge.id)) {
        const ref = ev.referenceId ? refs.get(ev.referenceId) : undefined;
        if (ref?.type !== 'http') continue;
        items.push({
          referenceId: ref.id,
          status: 'inferred',
          from: n,
          ...(ref.method ? { method: ref.method } : {}),
          url: ref.url,
          location: ref.location,
          snippet: ref.snippet,
          rationale: ev.rationale,
          candidates: repo
            .candidatesFor(ref.id)
            .map((c) => ({ ...c, node: repo.getNode(c.targetNodeId) })),
        });
      }
    }
  }
  return items;
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  return schema.parse(value);
}

class NotFound extends Error {}
class Conflict extends Error {}
