import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { styleText } from 'node:util';
import { startDaemon, WorkspaceHub } from '@linkmap/daemon';
import type { Confidence, GraphRepository } from '@linkmap/domain';
import { findPath, traverse } from '@linkmap/graph-engine';
import { linkWorkspace } from '@linkmap/linker';
import { WorkspaceRegistry, workspaceExists, workspaceIdFor } from '@linkmap/workspaces';
import {
  CliError,
  createWorkspace,
  describeNode,
  findWorkspace,
  findWorkspaceFolder,
  makeIndexer,
  openWorkspace,
  resolveNode,
} from './workspace.js';

export type Print = (line?: string) => void;

const CONFIDENCE_STYLE: Record<Confidence, Parameters<typeof styleText>[0]> = {
  confirmed: 'green',
  observed: 'cyan',
  detected: 'green',
  inferred: 'yellow',
  unresolved: 'red',
};

const badge = (c: Confidence) => styleText(CONFIDENCE_STYLE[c], c);

export function init(cwd: string, name: string | undefined, print: Print): void {
  if (findWorkspace(cwd))
    throw new CliError('A LinkMap workspace already exists here or in a parent folder.');
  const repo = createWorkspace(cwd, name ?? basename(resolve(cwd)));
  print(`Created workspace "${repo.getWorkspace()?.name}" in ${resolve(cwd, '.linkmap')}`);
  print('Next: linkmap add <path-to-repo>');
  repo.close();
}

export async function add(
  repo: GraphRepository,
  cwd: string,
  paths: string[],
  print: Print,
): Promise<void> {
  if (paths.length === 0) throw new CliError('Usage: linkmap add <path> [<path> ...]');
  const indexer = makeIndexer(repo);
  for (const path of paths) {
    const full = resolve(cwd, path);
    if (!existsSync(full)) throw new CliError(`No such folder: ${full}`);
    const project = await indexer.addProject(full);
    const types = project.types.length ? project.types.join(', ') : 'no known type';
    print(`Added ${project.name} (${types})`);
  }
  print('Next: linkmap scan');
}

export async function scan(repo: GraphRepository, print: Print): Promise<void> {
  if (repo.listProjects().length === 0)
    throw new CliError('No projects yet. Run `linkmap add <path>`.');
  const started = Date.now();
  const summary = await makeIndexer(repo).indexAll();
  const links = linkWorkspace(repo);
  const stats = repo.stats();

  print(
    `Indexed ${summary.indexed} file(s), ${summary.unchanged} unchanged, ${summary.removed} removed in ${Date.now() - started} ms`,
  );
  for (const e of summary.errors) print(styleText('red', `  error ${e.path}: ${e.message}`));
  for (const e of summary.syntaxErrors)
    print(
      styleText('yellow', `  syntax errors in ${e.path}: links from this file may be incomplete`),
    );
  const http = links.edges.filter((e) => e.kind === 'http_calls');
  const by = (c: Confidence) => http.filter((e) => e.confidence === c).length;
  print(`${stats.nodes} nodes, ${stats.edges} edges across ${stats.projects} project(s)`);
  print(
    `HTTP links: ${by('confirmed')} confirmed, ${by('detected')} detected, ${by('inferred')} inferred, ${stats.unresolved} unresolved`,
  );
  if (stats.unresolved > 0 || by('inferred') > 0) print('Review them with: linkmap review');
}

export function search(repo: GraphRepository, text: string, print: Print): void {
  const results = repo.searchNodes(text, 20).filter((n) => n.kind !== 'file');
  if (results.length === 0) {
    print(`No results for "${text}".`);
    return;
  }
  const projects = new Map(repo.listProjects().map((p) => [p.id, p.name]));
  for (const n of results)
    print(`${styleText('dim', projects.get(n.projectId) ?? '?')}  ${describeNode(n)}`);
}

export function show(repo: GraphRepository, query: string, print: Print): void {
  const node = resolveNode(repo, query);
  const project = repo.getProject(node.projectId);
  print(styleText('bold', describeNode(node)));
  print(`id ${node.id}  project ${project?.name}`);

  for (const [title, direction] of [
    ['Depends on', 'out'],
    ['Used by', 'in'],
  ] as const) {
    const edges = repo.edgesOf(node.id, direction).filter((e) => e.kind !== 'contains');
    if (edges.length === 0) continue;
    print();
    print(styleText('bold', `${title}:`));
    for (const edge of edges) {
      const other = repo.getNode(direction === 'out' ? edge.dst : edge.src);
      if (!other) continue;
      print(`  ${edge.kind.padEnd(10)} ${describeNode(other)}  ${badge(edge.confidence)}`);
      for (const ev of repo.evidenceFor(edge.id).slice(0, 3)) {
        print(
          styleText(
            'dim',
            `             ${ev.rationale} — ${ev.location?.path}:${ev.location?.startLine}`,
          ),
        );
      }
    }
  }
}

export function trace(repo: GraphRepository, from: string, to: string, print: Print): void {
  const a = resolveNode(repo, from);
  const b = resolveNode(repo, to);
  const path = findPath(repo, a.id, b.id);
  if (!path) {
    print(`No dependency path from ${a.name} to ${b.name}.`);
    return;
  }
  for (const [i, step] of path.entries()) {
    const arrow = step.via
      ? `${'  '.repeat(i - 1)}└─ ${step.via.kind} ${badge(step.via.confidence)} → `
      : '';
    print(`${arrow}${describeNode(step.node)}`);
  }
}

export function impact(repo: GraphRepository, query: string, print: Print): void {
  const node = resolveNode(repo, query);
  const reached = traverse(repo, node.id, 'in');
  print(
    styleText('bold', `Changing ${describeNode(node)} could affect ${reached.length} node(s):`),
  );
  const projects = new Map(repo.listProjects().map((p) => [p.id, p.name]));
  const byProject = Map.groupBy(reached, (r) => projects.get(r.node.projectId) ?? '?');
  for (const [project, items] of byProject) {
    print();
    print(styleText('bold', `${project}:`));
    for (const r of items.sort((x, y) => x.depth - y.depth)) {
      print(`  ${'·'.repeat(r.depth)} ${describeNode(r.node)}  ${badge(r.confidence)}`);
    }
  }
}

export function review(repo: GraphRepository, print: Print): void {
  const unresolved = repo.unresolvedReferences();
  const inferred = repo
    .findNodes({})
    .flatMap((n) => repo.edgesOf(n.id, 'out', ['http_calls']))
    .filter((e) => e.confidence === 'inferred');

  if (unresolved.length === 0 && inferred.length === 0) {
    print('Nothing to review.');
    return;
  }
  for (const ref of unresolved) {
    if (ref.type !== 'http') continue;
    print(
      `${badge('unresolved')} ${ref.id}  ${ref.method ?? '?'} ${ref.url}  (${ref.location.path}:${ref.location.startLine})`,
    );
  }
  for (const edge of inferred) {
    const src = repo.getNode(edge.src);
    for (const ev of repo.evidenceFor(edge.id)) {
      print(`${badge('inferred')} ${ev.referenceId}  ${src ? describeNode(src) : edge.src}`);
      print(styleText('dim', `  ${ev.rationale}`));
      for (const c of ev.referenceId ? repo.candidatesFor(ev.referenceId) : []) {
        const target = repo.getNode(c.targetNodeId);
        if (target) print(styleText('dim', `    candidate ${c.score}  ${describeNode(target)}`));
      }
    }
  }
  print();
  print(
    'Confirm a link: linkmap link <reference-id> <endpoint>   Reject: linkmap reject <reference-id>',
  );
}

export function decide(
  repo: GraphRepository,
  referenceId: string,
  target: string | null,
  print: Print,
): void {
  if (!repo.allReferences().some((r) => r.id === referenceId)) {
    throw new CliError(`Unknown reference "${referenceId}". See \`linkmap review\`.`);
  }
  const targetNode = target === null ? null : resolveNode(repo, target);
  repo.saveDecision({
    referenceId,
    targetNodeId: targetNode?.id ?? null,
    decidedAt: new Date().toISOString(),
  });
  linkWorkspace(repo);
  print(
    targetNode
      ? `Linked to ${describeNode(targetNode)}`
      : 'Rejected. It will no longer be reported.',
  );
}

export function projects(repo: GraphRepository, print: Print): void {
  for (const p of repo.listProjects()) print(`${p.name}  ${p.types.join(', ')}  ${p.rootPath}`);
}

/** Web UI build shipped next to the CLI in the monorepo. */
/** Bundle layout (./web beside linkmap.mjs, ADR-0005) first, then the workspace build. */
const WEB_ROOT = [new URL('./web', import.meta.url), new URL('../../web/dist', import.meta.url)]
  .map((u) => fileURLToPath(u))
  .find((dir) => existsSync(join(dir, 'index.html')));

/**
 * Serves every registered workspace (ADR-0006). When run inside a workspace, that one is
 * registered if needed and the link opens on it.
 */
export async function serve(
  cwd: string,
  explicit: string | undefined,
  port: number,
  print: Print,
): Promise<void> {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new CliError('Port must be 0–65535.');
  let current: string | undefined;
  if (explicit || findWorkspaceFolder(cwd)) {
    const repo = openWorkspace(cwd, explicit);
    repo.close();
    current = workspaceIdFor(
      (explicit && resolve(explicit)) || (findWorkspaceFolder(cwd) as string),
    );
  }
  const hub = new WorkspaceHub();
  const daemon = await startDaemon({
    hub,
    port,
    ...(WEB_ROOT ? { webRoot: WEB_ROOT } : {}),
  });
  const count = hub.registry.list().length;
  print(`LinkMap is running at ${daemon.url} (${count} workspace${count === 1 ? '' : 's'})`);
  print(`Open this link (it contains your session key): ${daemon.openUrl(current)}`);
  if (!WEB_ROOT)
    print(
      styleText(
        'yellow',
        'Web UI not built yet: run `pnpm --filter @linkmap/web build`. The API works without it.',
      ),
    );
  print('Press Ctrl+C to stop.');
}

export function workspaces(print: Print): void {
  const registry = new WorkspaceRegistry();
  const all = registry.list();
  if (all.length === 0) {
    print('No workspaces yet. Run `linkmap init` in a folder, or create one in `linkmap serve`.');
    return;
  }
  for (const w of all) {
    const state = workspaceExists(w.path) ? '' : styleText('red', '  (missing)');
    print(`${w.name}  ${w.path}${state}`);
  }
  print(styleText('dim', `Registry: ${registry.home}`));
}
