import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type {
  ExternalService,
  ExternalUse,
  GraphView,
  ServiceCategory,
} from '@linkmap/api-contract';
import type { GraphEdge, GraphNode, GraphRepository } from '@linkmap/domain';
import { walkProject } from '@linkmap/indexer';
import { normalizePath } from '@linkmap/linker';
import { serviceForHost, serviceForModule } from './catalogue.js';
import { findConnections, isConfigFile } from './connections.js';
import { unknownApis } from './unknown-apis.js';

const SOURCE = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.kt',
  '.kts',
  '.java',
]);
const IMPORT_PATTERNS = [
  /\bfrom\s+['"]([^'"]+)['"]/g, // ES import ... from 'x'
  /\bimport\s+['"]([^'"]+)['"]/g, // import 'x'
  /\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g,
  /^[ \t]*from\s+([\w.]+)\s+import\b/gm, // Python
  /^[ \t]*import\s+([\w.]+)/gm, // Python, Kotlin, Java
];

/** Imports of known service libraries in one file's text. */
export function sdkImports(text: string): { module: string; line: number }[] {
  const found = new Map<string, number>();
  for (const pattern of IMPORT_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const module = m[1] ?? '';
      if (found.has(module) || !serviceForModule(module)) continue;
      found.set(module, text.slice(0, m.index).split('\n').length);
    }
  }
  return [...found].map(([module, line]) => ({ module, line }));
}

const caches = new WeakMap<GraphRepository, { key: string; services: ExternalService[] }>();

const MAX_CONFIG_BYTES = 200_000;

async function readSmall(file: string): Promise<string | undefined> {
  try {
    if ((await stat(file)).size > MAX_CONFIG_BYTES) return undefined;
    return await readFile(file, 'utf8');
  } catch {
    return undefined; // Moved or deleted since the last scan.
  }
}

/**
 * Config files of a project: those git keeps, plus top-level .env files, which git usually
 * ignores. Only the service, host, port and database name are kept from them, never
 * credentials.
 */
async function configFiles(root: string): Promise<string[]> {
  const files = new Set<string>();
  try {
    for (const p of await walkProject(root, isConfigFile)) files.add(p);
    for (const name of await readdir(root)) if (name.startsWith('.env')) files.add(name);
  } catch {
    // Folder gone; the scan reports it.
  }
  return [...files];
}

/**
 * What the workspace talks to outside its repositories: services (from URLs called and
 * libraries imported), databases, caches and queues (also from connection strings, compose
 * images and settings), and APIs whose code is not in the workspace.
 */
export async function externalServices(repo: GraphRepository): Promise<ExternalService[]> {
  const key = repo.changeMark();
  const cached = caches.get(repo);
  if (cached?.key === key) return cached.services;

  const ignored = new Set(repo.ignoredHosts().map((h) => h.toLowerCase()));
  const byId = new Map<
    string,
    { name: string; category: ServiceCategory; hosts: Set<string>; uses: ExternalUse[] }
  >();
  const entry = (id: string, name: string, category: ServiceCategory = 'api') => {
    let e = byId.get(id);
    if (!e) {
      e = { name, category, hosts: new Set(), uses: [] };
      byId.set(id, e);
    }
    return e;
  };

  for (const ref of repo.allReferences()) {
    if (ref.type !== 'http') continue;
    const host = normalizePath(ref.url).externalHost?.toLowerCase();
    if (!host) continue;
    const known = serviceForHost(host);
    const e = entry(known?.id ?? host, known?.name ?? host, known?.category ?? 'api');
    e.hosts.add(host);
    const from = repo.getNode(ref.fromNodeId);
    e.uses.push({
      projectId: ref.location.projectId,
      path: ref.location.path,
      line: ref.location.startLine,
      how: 'http',
      detail: `${ref.method ? `${ref.method} ` : ''}${ref.url}`,
      ...(from ? { from } : {}),
    });
  }

  /** Records connection strings, images and database settings found in a file. */
  const addConnections = (projectId: string, path: string, text: string) => {
    for (const c of findConnections(path, text)) {
      const e = entry(c.service.id, c.service.name, c.service.category);
      if (c.host) e.hosts.add(c.host.toLowerCase());
      e.uses.push({ projectId, path, line: c.line, how: 'config', detail: c.detail });
    }
  };

  for (const project of repo.listProjects()) {
    for (const path of await configFiles(project.rootPath)) {
      const text = await readSmall(join(project.rootPath, path));
      if (text !== undefined) addConnections(project.id, path, text);
    }
  }

  for (const project of repo.listProjects()) {
    for (const path of repo.fileHashes(project.id).keys()) {
      if (!SOURCE.has(extname(path).toLowerCase())) continue;
      let text: string;
      try {
        text = await readFile(join(project.rootPath, path), 'utf8');
      } catch {
        continue; // Moved or deleted since the last scan.
      }
      addConnections(project.id, path, text);
      for (const { module, line } of sdkImports(text)) {
        const s = serviceForModule(module);
        if (!s) continue;
        entry(s.id, s.name, s.category).uses.push({
          projectId: project.id,
          path,
          line,
          how: 'sdk',
          detail: module,
        });
      }
    }
  }

  const services = [...byId].map(([id, e]): ExternalService => {
    const hosts = [...e.hosts].sort();
    return {
      id,
      name: e.name,
      category: e.category,
      hosts,
      ignored: hosts.length > 0 && hosts.every((h) => ignored.has(h)),
      uses: e.uses.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
    };
  });
  services.sort((a, b) => b.uses.length - a.uses.length || a.name.localeCompare(b.name));
  const all = [...services, ...(await unknownApis(repo))];
  caches.set(repo, { key, services: all });
  return all;
}

/** Node id for an outside service on the map. */
export const serviceNodeId = (id: string) => `service:${id}`;

/**
 * Adds outside services to a map view, linked from whatever the view shows: the calling
 * function or component when it is on the map, otherwise its repository.
 */
export function withServices(view: GraphView, services: readonly ExternalService[]): GraphView {
  const shown = new Set(view.nodes.map((n) => n.id));
  const nodes: GraphNode[] = [];
  const edges = new Map<string, GraphEdge & { count: number }>();
  for (const s of services) {
    const dst = serviceNodeId(s.id);
    for (const use of s.uses) {
      const src =
        (use.from && shown.has(use.from.id) && use.from.id) ||
        view.nodes.find(
          (n) =>
            n.kind !== 'project' && n.projectId === use.projectId && n.location?.path === use.path,
        )?.id ||
        (shown.has(use.projectId) ? use.projectId : undefined);
      if (!src) continue;
      const key = `${src}>${dst}`;
      const edge = edges.get(key);
      if (edge) edge.count++;
      else
        edges.set(key, {
          id: key,
          src,
          dst,
          kind: 'http_calls',
          confidence: 'detected',
          props: { external: true },
          count: 1,
        });
    }
    if ([...edges.values()].some((e) => e.dst === dst)) {
      nodes.push({
        id: dst,
        projectId: 'external',
        kind: 'external_service',
        name: s.name,
        qualifiedName: s.hosts.join(', ') || s.name,
        props: {
          hosts: s.hosts,
          uses: s.uses.length,
          ignored: s.ignored,
          serviceId: s.id,
          category: s.category,
          ...(s.suggestions?.length ? { suggestions: s.suggestions.length } : {}),
        },
      });
    }
  }
  return { ...view, nodes: [...view.nodes, ...nodes], edges: [...view.edges, ...edges.values()] };
}
