import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { GraphNode } from '@linkmap/domain';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { jvmHttpPlugin } from '@linkmap/plugin-fw-jvm-http';
import { androidDetector, retrofitPlugin } from '@linkmap/plugin-fw-retrofit';
import { javaPlugin } from '@linkmap/plugin-lang-java';
import { kotlinPlugin } from '@linkmap/plugin-lang-kotlin';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { linkWorkspace } from '../src/index.js';

/** Golden graph for Kotlin + Retrofit -> Express (fixtures/android + fixtures/shop/api). */
const FIXTURES = resolve(import.meta.dirname, '../../../fixtures');
const expected = JSON.parse(
  readFileSync(join(FIXTURES, 'android/expected-links.json'), 'utf8'),
) as { http: string[]; calls: string[]; unresolved: string[] };

describe('golden graph: android (Kotlin, Java -> Express)', () => {
  const repo = new SqliteGraphRepository(':memory:');
  const names = new Map<string, string>();

  beforeAll(async () => {
    repo.createWorkspace('android');
    const indexer = new Indexer({
      repository: repo,
      plugins: [
        typescriptPlugin,
        expressPlugin,
        kotlinPlugin,
        javaPlugin,
        retrofitPlugin,
        jvmHttpPlugin,
      ],
      detectors: [expressDetector, androidDetector],
    });
    for (const [name, path] of [
      ['app', join(FIXTURES, 'android')],
      ['api', join(FIXTURES, 'shop/api')],
    ] as const) {
      names.set((await indexer.addProject(path, name)).id, name);
    }
    const summary = await indexer.indexAll();
    expect(summary.errors).toEqual([]);
    linkWorkspace(repo);
  });

  const label = (n: GraphNode) =>
    n.kind === 'endpoint'
      ? `${names.get(n.projectId)}:${n.props.method} ${n.props.fullPath}`
      : `${names.get(n.projectId)}:${n.qualifiedName.split('#')[1]}`;

  const edges = (kind: 'http_calls' | 'calls', project: string) => {
    const out: string[] = [];
    for (const node of repo.findNodes({})) {
      if (names.get(node.projectId) !== project) continue;
      for (const edge of repo.edgesOf(node.id, 'out', [kind])) {
        const target = repo.getNode(edge.dst);
        if (target) out.push(`${label(node)} -> ${label(target)}`);
      }
    }
    return out.sort();
  };

  it('detects the Android app', () => {
    const app = repo.listProjects().find((p) => p.name === 'app');
    expect(app?.types).toEqual(['android-app', 'jvm', 'retrofit-client']);
  });

  it('matches every HTTP call to its endpoint and nothing else', () => {
    expect(edges('http_calls', 'app')).toEqual([...expected.http].sort());
  });

  it('follows screen -> view model -> repository -> API', () => {
    expect(edges('calls', 'app')).toEqual([...expected.calls].sort());
  });

  it('leaves the outside service unresolved', () => {
    const urls = repo.unresolvedReferences().map((r) => (r.type === 'http' ? r.url : r.name));
    expect(urls).toEqual(expected.unresolved);
  });
});
