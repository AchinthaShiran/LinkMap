import type { GraphNode } from '@linkmap/domain';
import type { NodeIndex } from './node-index.js';
import { joinPaths } from './paths.js';

interface PyImport {
  module: string;
  level: number;
  name?: string;
}

interface FastapiFileInfo {
  routers: Record<string, string>;
  mounts: { target: string; prefix: string; mountedOn: string }[];
  imports: Record<string, PyImport>;
}

interface RouterRef {
  file: string;
  name: string;
}

const MAX_DEPTH = 10;
/** Folders Python projects commonly put their top-level package in. */
const SOURCE_ROOTS = ['', 'src/'];

/**
 * Every full path of each FastAPI endpoint: include_router prefixes (following imports
 * across modules), then the router's own APIRouter(prefix=...), then the route path.
 */
export function composeFastapiPaths(index: NodeIndex): Map<string, string[]> {
  const files = new Map<string, Map<string, FastapiFileInfo>>();
  for (const node of index.allFileNodes()) {
    const info = node.props.fastapi as FastapiFileInfo | undefined;
    const path = node.location?.path;
    if (!info || !path) continue;
    const byPath = files.get(node.projectId) ?? new Map<string, FastapiFileInfo>();
    files.set(node.projectId, byPath);
    byPath.set(path, info);
  }

  function moduleFile(
    projectId: string,
    fromFile: string,
    imp: PyImport,
    extra?: string,
  ): string | undefined {
    const dotted = [imp.module, extra].filter(Boolean).join('.').replaceAll('.', '/');
    const bases: string[] = [];
    if (imp.level > 0) {
      const dir = fromFile.split('/').slice(0, -1);
      for (let i = 1; i < imp.level; i++) dir.pop();
      bases.push([...dir, dotted].filter(Boolean).join('/'));
    } else {
      for (const root of SOURCE_ROOTS) bases.push(root + dotted);
    }
    for (const base of bases) {
      for (const candidate of [`${base}.py`, `${base}/__init__.py`]) {
        if (index.fileNode(projectId, candidate)) return candidate;
      }
    }
    return undefined;
  }

  /** Which router a mount expression such as `chat.router` or `users_router` refers to. */
  function resolveTarget(projectId: string, file: string, target: string): RouterRef | undefined {
    const info = files.get(projectId)?.get(file);
    if (!info) return undefined;
    const [head, ...rest] = target.split('.');
    if (!head) return undefined;
    if (rest.length === 0) {
      if (head in info.routers) return { file, name: head };
      const imp = info.imports[head];
      if (!imp?.name) return undefined;
      const source = moduleFile(projectId, file, imp);
      return source ? { file: source, name: imp.name } : undefined;
    }
    const imp = info.imports[head];
    if (!imp) return undefined;
    const attr = rest.join('.');
    // `from app.routes import chat` -> chat is usually a module (app/routes/chat.py).
    const source = imp.name
      ? (moduleFile(projectId, file, imp, imp.name) ?? moduleFile(projectId, file, imp))
      : moduleFile(projectId, file, imp);
    return source ? { file: source, name: attr } : undefined;
  }

  const mountsOf = new Map<string, { at: RouterRef; prefix: string }[]>();
  for (const [projectId, byPath] of files) {
    for (const [file, info] of byPath) {
      for (const mount of info.mounts) {
        const target = resolveTarget(projectId, file, mount.target);
        if (!target) continue;
        const key = `${projectId}\u0000${target.file}\u0000${target.name}`;
        const list = mountsOf.get(key) ?? [];
        list.push({ at: { file, name: mount.mountedOn }, prefix: mount.prefix });
        mountsOf.set(key, list);
      }
    }
  }

  function prefixes(projectId: string, ref: RouterRef, depth: number): string[] {
    const own = files.get(projectId)?.get(ref.file)?.routers[ref.name] ?? '';
    const mounts =
      depth > MAX_DEPTH
        ? []
        : (mountsOf.get(`${projectId}\u0000${ref.file}\u0000${ref.name}`) ?? []);
    const parents =
      mounts.length === 0
        ? ['/']
        : mounts.flatMap((m) =>
            prefixes(projectId, m.at, depth + 1).map((p) => joinPaths(p, m.prefix)),
          );
    return parents.map((p) => joinPaths(p, own));
  }

  const out = new Map<string, string[]>();
  for (const endpoint of index.endpoints as GraphNode[]) {
    if (endpoint.props.framework !== 'fastapi' || !endpoint.location) continue;
    const ref = { file: endpoint.location.path, name: String(endpoint.props.router) };
    const local = String(endpoint.props.localPath ?? '');
    out.set(endpoint.id, [
      ...new Set(prefixes(endpoint.projectId, ref, 0).map((p) => joinPaths(p, local))),
    ]);
  }
  return out;
}
