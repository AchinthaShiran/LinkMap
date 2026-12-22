import type { GraphNode } from '@linkmap/domain';
import type { NodeIndex } from './node-index.js';
import { joinPaths } from './paths.js';

interface ExpressMount {
  prefix: string;
  router: string;
  importedFrom?: string;
  mountedOn: string;
}

interface ExpressFileInfo {
  mounts: ExpressMount[];
  routers: string[];
  defaultExport: string | null;
}

const MAX_DEPTH = 10;

/**
 * Works out every full path of each Express endpoint by following
 * app.use(prefix, router) mounts across files.
 */
export function composeExpressPaths(index: NodeIndex): Map<string, string[]> {
  const files = index
    .allFileNodes()
    .map((node) => ({ node, info: node.props.express as ExpressFileInfo | undefined }))
    .filter((f): f is { node: GraphNode; info: ExpressFileInfo } => Boolean(f.info));

  /** Prefixes under which `routerVar` declared in `file` is reachable. */
  function prefixes(projectId: string, file: string, routerVar: string, depth: number): string[] {
    if (depth > MAX_DEPTH) return [];
    const result: string[] = [];
    for (const { node, info } of files) {
      if (node.projectId !== projectId) continue;
      const mountFile = node.location?.path ?? '';
      for (const mount of info.mounts) {
        if (!mountTargets(mount, mountFile, file, routerVar)) continue;
        for (const parent of prefixes(projectId, mountFile, mount.mountedOn, depth + 1)) {
          result.push(joinPaths(parent, mount.prefix));
        }
      }
    }
    // Not mounted anywhere: it is the app itself (or an unmounted router).
    return result.length > 0 ? result : ['/'];
  }

  function mountTargets(mount: ExpressMount, mountFile: string, file: string, routerVar: string) {
    if (!mount.importedFrom) return mountFile === file && mount.router === routerVar;
    const projectId = files.find((f) => f.node.location?.path === mountFile)?.node.projectId ?? '';
    if (index.resolveModule(projectId, mountFile, mount.importedFrom) !== file) return false;
    const target = files.find(
      (f) => f.node.projectId === projectId && f.node.location?.path === file,
    );
    // The imported module exports this router: as default, via module.exports, or as its only router.
    return (
      target?.info.defaultExport === routerVar ||
      (target?.info.routers.length === 1 && target.info.routers[0] === routerVar)
    );
  }

  const out = new Map<string, string[]>();
  for (const endpoint of index.endpoints) {
    if (endpoint.props.framework !== 'express' || !endpoint.location) continue;
    const local = String(endpoint.props.localPath);
    const router = String(endpoint.props.router);
    const paths = prefixes(endpoint.projectId, endpoint.location.path, router, 0).map((p) =>
      joinPaths(p, local),
    );
    out.set(endpoint.id, [...new Set(paths)]);
  }
  return out;
}
