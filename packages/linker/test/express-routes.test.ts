import type { GraphNode } from '@linkmap/domain';
import { describe, expect, it } from 'vitest';
import { composeExpressPaths } from '../src/index.js';
import { NodeIndex } from '../src/node-index.js';

const file = (projectId: string, path: string, express: unknown): GraphNode => ({
  id: `${projectId}:${path}`,
  projectId,
  kind: 'file',
  name: path,
  qualifiedName: path,
  location: { projectId, path, startLine: 1, endLine: 1 },
  props: { express },
});

const endpoint = (projectId: string, path: string, localPath: string): GraphNode => ({
  id: `${projectId}:${path}:${localPath}`,
  projectId,
  kind: 'endpoint',
  name: localPath,
  qualifiedName: localPath,
  location: { projectId, path, startLine: 2, endLine: 2 },
  props: { framework: 'express', method: 'GET', localPath, router: 'router' },
});

describe('composeExpressPaths', () => {
  it('keeps mounts inside their own project when file paths collide', () => {
    const router = { mounts: [], routers: ['router'], defaultExport: 'router' };
    const mount = (prefix: string) => ({
      mounts: [{ prefix, router: 'r', importedFrom: './routes.js', mountedOn: 'app' }],
      routers: [],
      defaultExport: null,
    });
    const index = new NodeIndex([
      file('a', 'src/server.js', mount('/orders')),
      file('a', 'src/routes.js', router),
      endpoint('a', 'src/routes.js', '/:id'),
      file('b', 'src/server.js', mount('/users')),
      file('b', 'src/routes.js', router),
      endpoint('b', 'src/routes.js', '/:id'),
    ]);
    const paths = composeExpressPaths(index);
    expect(paths.get('a:src/routes.js:/:id')).toEqual(['/orders/:id']);
    expect(paths.get('b:src/routes.js:/:id')).toEqual(['/users/:id']);
  });
});
