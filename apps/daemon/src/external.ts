import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { ExternalService, ExternalUse, GraphView } from '@linkmap/api-contract';
import type { GraphEdge, GraphNode, GraphRepository } from '@linkmap/domain';
import { normalizePath } from '@linkmap/linker';

/** Known services, matched by the module a file imports or the host it calls. */
const CATALOGUE: { id: string; name: string; modules: string[]; hosts: RegExp }[] = [
  {
    id: 'vertex-ai',
    name: 'Google Vertex AI',
    modules: [
      '@google-cloud/vertexai',
      'vertexai',
      'google.cloud.aiplatform',
      'com.google.cloud.vertexai',
    ],
    hosts: /aiplatform\.googleapis\.com$/,
  },
  {
    id: 'gemini',
    name: 'Google Gemini API',
    modules: [
      '@google/genai',
      '@google/generative-ai',
      'google.genai',
      'google.generativeai',
      'com.google.ai.client.generativeai',
      'com.google.genai',
    ],
    hosts: /generativelanguage\.googleapis\.com$/,
  },
  {
    id: 'anthropic',
    name: 'Claude API (Anthropic)',
    modules: ['@anthropic-ai/sdk', 'anthropic', 'com.anthropic'],
    hosts: /(^|\.)anthropic\.com$/,
  },
  { id: 'openai', name: 'OpenAI', modules: ['openai', 'com.openai'], hosts: /(^|\.)openai\.com$/ },
  {
    id: 'stripe',
    name: 'Stripe',
    modules: ['stripe', 'com.stripe', '@stripe/stripe-js'],
    hosts: /(^|\.)stripe\.com$/,
  },
  {
    id: 'firebase',
    name: 'Firebase',
    modules: ['firebase', 'firebase-admin', 'firebase_admin', 'com.google.firebase'],
    hosts: /(firebaseio\.com|firebase\.googleapis\.com|firestore\.googleapis\.com)$/,
  },
  {
    id: 'supabase',
    name: 'Supabase',
    modules: ['@supabase/supabase-js', 'supabase'],
    hosts: /\.supabase\.co$/,
  },
  {
    id: 'aws',
    name: 'Amazon Web Services',
    modules: ['@aws-sdk', 'aws-sdk', 'boto3', 'software.amazon.awssdk', 'com.amazonaws'],
    hosts: /\.amazonaws\.com$/,
  },
  {
    id: 'azure',
    name: 'Microsoft Azure',
    modules: ['@azure', 'azure', 'com.azure', 'com.microsoft.azure'],
    hosts: /\.azure\.com$|\.windows\.net$/,
  },
  { id: 'twilio', name: 'Twilio', modules: ['twilio', 'com.twilio'], hosts: /(^|\.)twilio\.com$/ },
  {
    id: 'sendgrid',
    name: 'SendGrid',
    modules: ['@sendgrid', 'sendgrid', 'com.sendgrid'],
    hosts: /(^|\.)sendgrid\.com$/,
  },
  {
    id: 'google-cloud',
    name: 'Google Cloud',
    modules: ['@google-cloud', 'googleapis', 'google.cloud', 'com.google.cloud', 'com.google.api'],
    hosts: /\.googleapis\.com$/,
  },
];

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

function serviceForModule(module: string) {
  return CATALOGUE.find((s) =>
    s.modules.some((m) => module === m || module.startsWith(`${m}/`) || module.startsWith(`${m}.`)),
  );
}

function serviceForHost(host: string) {
  return CATALOGUE.find((s) => s.hosts.test(host));
}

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

/** Outside services the workspace calls, from absolute URLs and library imports. */
export async function externalServices(repo: GraphRepository): Promise<ExternalService[]> {
  const key = repo.changeMark();
  const cached = caches.get(repo);
  if (cached?.key === key) return cached.services;

  const ignored = new Set(repo.ignoredHosts().map((h) => h.toLowerCase()));
  const byId = new Map<string, { name: string; hosts: Set<string>; uses: ExternalUse[] }>();
  const entry = (id: string, name: string) => {
    let e = byId.get(id);
    if (!e) {
      e = { name, hosts: new Set(), uses: [] };
      byId.set(id, e);
    }
    return e;
  };

  for (const ref of repo.allReferences()) {
    if (ref.type !== 'http') continue;
    const host = normalizePath(ref.url).externalHost?.toLowerCase();
    if (!host) continue;
    const known = serviceForHost(host);
    const e = entry(known?.id ?? host, known?.name ?? host);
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

  for (const project of repo.listProjects()) {
    for (const path of repo.fileHashes(project.id).keys()) {
      if (!SOURCE.has(extname(path).toLowerCase())) continue;
      let text: string;
      try {
        text = await readFile(join(project.rootPath, path), 'utf8');
      } catch {
        continue; // Moved or deleted since the last scan.
      }
      for (const { module, line } of sdkImports(text)) {
        const s = serviceForModule(module);
        if (!s) continue;
        entry(s.id, s.name).uses.push({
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
      hosts,
      ignored: hosts.length > 0 && hosts.every((h) => ignored.has(h)),
      uses: e.uses.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
    };
  });
  services.sort((a, b) => b.uses.length - a.uses.length || a.name.localeCompare(b.name));
  caches.set(repo, { key, services });
  return services;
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
            n.kind !== 'project' &&
            n.projectId === use.projectId &&
            n.location?.path === use.path,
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
        props: { hosts: s.hosts, uses: s.uses.length, ignored: s.ignored, serviceId: s.id },
      });
    }
  }
  return { ...view, nodes: [...view.nodes, ...nodes], edges: [...view.edges, ...edges.values()] };
}
