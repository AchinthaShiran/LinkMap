import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import type { ExternalService, ExternalUse, ServiceSuggestion } from '@linkmap/api-contract';
import type { GraphRepository } from '@linkmap/domain';
import { ALWAYS_SKIPPED, walkProject } from '@linkmap/indexer';
import { normalizePath, WILDCARD } from '@linkmap/linker';
import { endpointTargets } from './views.js';

/** Files that mark a folder as a project another repository might call. */
const PROJECT_MARKERS = [
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'build.gradle',
  'build.gradle.kts',
  'pom.xml',
  'go.mod',
  'Cargo.toml',
  'composer.json',
  'Gemfile',
];
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|py|kt|java|go|rb|php|cs|rs)$/i;
const CONFIG =
  /(^|\/)(\.env[\w.-]*|application[\w.-]*\.(properties|ya?ml)|package\.json|.*\.toml)$/i;
const MAX_FOLDERS = 30;
const MAX_FILES = 400;
const MAX_BYTES = 200_000;
/** Words in folder and route names that say nothing about which service it is. */
const NOISE = new Set([
  'api',
  'apis',
  'service',
  'services',
  'server',
  'backend',
  'app',
  'v1',
  'v2',
  'rest',
  'web',
  'svc',
]);
const PREFIX_WORDS = /^(api|apis|rest|v\d+)$/i;

interface Group {
  key: string;
  label: string;
  /** Route prefix, e.g. "/api/payments"; empty when only the port is known. */
  prefix: string;
  port?: string;
  uses: ExternalUse[];
}

/** "localhost:4001" when a call names a local port. */
function localPort(url: string): string | undefined {
  return /^[a-z]+:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{2,5})/i.exec(url)?.[1];
}

/** The leading static segments that name a service: "/api/payments", "/payments". */
function routePrefix(url: string): string {
  const segments = normalizePath(url).segments;
  const out: string[] = [];
  for (const s of segments) {
    if (s === WILDCARD || s.includes('{')) break;
    out.push(s);
    if (!PREFIX_WORDS.test(s)) break;
  }
  return out.length ? `/${out.join('/')}` : '';
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length > 2 && !NOISE.has(w));

/**
 * Calls to APIs whose code is not in the workspace: unresolved calls to a route prefix that no
 * endpoint in the workspace serves. Grouped by local port or route prefix.
 */
function unknownGroups(repo: GraphRepository): Group[] {
  const served = endpointTargets(repo).map((e) => normalizePath(e.path).segments.join('/'));
  const groups = new Map<string, Group>();
  for (const ref of repo.unresolvedReferences()) {
    if (ref.type !== 'http' || normalizePath(ref.url).externalHost) continue;
    const prefix = routePrefix(ref.url);
    const port = localPort(ref.url);
    const bare = prefix.slice(1);
    if (bare && served.some((p) => p === bare || p.startsWith(`${bare}/`))) continue;
    if (!prefix && !port) continue; // Nothing to tell which service it is.
    const key = port ? `localhost:${port}` : prefix;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        label: port ? `API on localhost:${port}` : `API under ${prefix}`,
        prefix,
        ...(port ? { port } : {}),
        uses: [],
      };
      groups.set(key, g);
    }
    if (!g.prefix && prefix) g.prefix = prefix;
    const from = repo.getNode(ref.fromNodeId);
    g.uses.push({
      projectId: ref.location.projectId,
      path: ref.location.path,
      line: ref.location.startLine,
      how: 'http',
      detail: `${ref.method ? `${ref.method} ` : ''}${ref.url}`,
      ...(from ? { from } : {}),
    });
  }
  return [...groups.values()];
}

/** Folders next to the workspace's repositories that look like projects and are not in it. */
async function nearbyFolders(repo: GraphRepository): Promise<string[]> {
  const roots = repo.listProjects().map((p) => resolve(p.rootPath));
  const norm = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const taken = new Set(roots.map(norm));
  const contains = (dir: string) =>
    roots.some((r) => norm(r).startsWith(norm(dir.endsWith(sep) ? dir : dir + sep)));
  const parents = new Set(roots.flatMap((r) => [dirname(r), dirname(dirname(r))]));
  const found: string[] = [];
  for (const parent of parents) {
    let entries: string[];
    try {
      entries = (await readdir(parent, { withFileTypes: true }))
        .filter(
          (e) => e.isDirectory() && !e.name.startsWith('.') && !ALWAYS_SKIPPED.includes(e.name),
        )
        .map((e) => join(parent, e.name));
    } catch {
      continue;
    }
    for (const dir of entries) {
      if (taken.has(norm(dir)) || contains(dir) || found.includes(dir)) continue;
      if (PROJECT_MARKERS.some((m) => existsSync(join(dir, m)))) found.push(dir);
      if (found.length >= MAX_FOLDERS) return found;
    }
  }
  return found;
}

/** The text of a folder's source and config files, for matching routes and ports. */
async function folderText(dir: string): Promise<{ source: string; config: string }> {
  let files: string[] = [];
  try {
    files = (await walkProject(dir, (p) => SOURCE.test(p) || CONFIG.test(p))).slice(0, MAX_FILES);
  } catch {
    return { source: '', config: '' };
  }
  // .env files are usually ignored by git, so the walk skips them; read the top-level ones.
  try {
    for (const name of await readdir(dir)) if (name.startsWith('.env')) files.push(name);
  } catch {
    // Unreadable folder.
  }
  const source: string[] = [];
  const config: string[] = [];
  for (const rel of files) {
    try {
      const full = join(dir, rel);
      if ((await stat(full)).size > MAX_BYTES) continue;
      const text = await readFile(full, 'utf8');
      (CONFIG.test(rel) ? config : source).push(text);
    } catch {
      // Moved or unreadable.
    }
  }
  return { source: source.join('\n'), config: config.join('\n') };
}

const PORT_PATTERNS = (port: string) => [
  new RegExp(`\\bPORT\\s*[=:]\\s*["']?${port}\\b`, 'i'),
  new RegExp(`server\\.port\\s*[=:]\\s*${port}\\b`),
  new RegExp(`listen\\(\\s*${port}\\b`),
  new RegExp(`--port[= ]${port}\\b`),
  new RegExp(`port\\s*[=:]\\s*${port}\\b`, 'i'),
];

/** Scores a folder for one unknown API: route text in its code, a matching port, its name. */
function score(group: Group, name: string, text: { source: string; config: string }) {
  const reasons: string[] = [];
  let points = 0;
  if (group.prefix && text.source.includes(group.prefix)) {
    points += 3;
    reasons.push(`its code mentions ${group.prefix}`);
  } else {
    const last = group.prefix.split('/').pop();
    if (last && !PREFIX_WORDS.test(last) && new RegExp(`['"\`]/${last}\\b`).test(text.source)) {
      points += 2;
      reasons.push(`its code has routes under /${last}`);
    }
  }
  if (
    group.port &&
    PORT_PATTERNS(group.port).some((re) => re.test(`${text.config}\n${text.source}`))
  ) {
    points += 3;
    reasons.push(`it listens on port ${group.port}`);
  }
  const shared = words(name).filter((w) => words(group.prefix).includes(w));
  if (shared.length) {
    points += 2;
    reasons.push(`its name matches "${shared[0]}"`);
  }
  return { points, reasons };
}

const caches = new WeakMap<GraphRepository, { key: string; apis: ExternalService[] }>();

/**
 * APIs the workspace calls whose code is not in it, each with folders on this computer that
 * may hold that code. Cached until the map changes.
 */
export async function unknownApis(repo: GraphRepository): Promise<ExternalService[]> {
  const key = repo.changeMark();
  const cached = caches.get(repo);
  if (cached?.key === key) return cached.apis;

  const groups = unknownGroups(repo);
  const folders = groups.length ? await nearbyFolders(repo) : [];
  const texts = new Map<string, { source: string; config: string }>();
  for (const dir of folders) texts.set(dir, await folderText(dir));

  const apis = groups.map((g): ExternalService => {
    const suggestions: ServiceSuggestion[] = folders
      .map((dir) => {
        const { points, reasons } = score(
          g,
          basename(dir),
          texts.get(dir) ?? { source: '', config: '' },
        );
        return { path: dir, name: basename(dir), reasons, score: points };
      })
      .filter((s) => s.score >= 2)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 3);
    return {
      id: `unknown:${g.key}`,
      name: g.label,
      category: 'unknown-api',
      hosts: [],
      ignored: false,
      uses: g.uses.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
      suggestions,
    };
  });
  caches.set(repo, { key, apis });
  return apis;
}
