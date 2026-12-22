import type { GraphNode } from '@linkmap/domain';

/** The repository and a readable name: "web  ProductCard". */
function line(n: GraphNode, projects: ReadonlyMap<string, string>): string {
  const repo = projects.get(n.projectId) ?? 'outside';
  const name =
    n.kind === 'endpoint'
      ? `${n.props.method ?? ''} ${n.props.fullPath ?? n.props.localPath ?? n.name}`.trim()
      : n.name;
  return `[${repo}] ${name}`;
}

const VERB: Record<string, string> = {
  http_calls: 'HTTP request',
  calls: 'calls',
  renders: 'renders',
  imports: 'imports',
  implements_endpoint: 'handled by',
};

/** A route drawn top to bottom, one step per box. */
export function routeDiagram(
  steps: readonly { node: GraphNode; via?: { kind: string } }[],
  projects: ReadonlyMap<string, string>,
): string {
  const rows: string[] = [];
  for (const [i, s] of steps.entries()) {
    if (i > 0) rows.push('   │', `   │ ${VERB[s.via?.kind ?? ''] ?? s.via?.kind ?? ''}`, '   ▼');
    rows.push(`┌ ${line(s.node, projects)}`);
  }
  return ['```', ...rows, '```'].join('\n');
}

/** What an item uses and what uses it, around it. */
export function neighbourhood(
  centre: GraphNode,
  incoming: readonly GraphNode[],
  outgoing: readonly GraphNode[],
  projects: ReadonlyMap<string, string>,
  max = 6,
): string {
  const list = (items: readonly GraphNode[], arrow: string) => [
    ...items.slice(0, max).map((n) => `  ${arrow} ${line(n, projects)}`),
    ...(items.length > max ? [`  ${arrow} … and ${items.length - max} more`] : []),
  ];
  return [
    '```',
    ...(incoming.length ? ['used by', ...list(incoming, '◀'), ''] : []),
    `● ${line(centre, projects)}`,
    ...(outgoing.length ? ['', 'uses', ...list(outgoing, '▶')] : []),
    '```',
  ].join('\n');
}

/** A dependency tree with branches. */
export function tree(
  root: GraphNode,
  items: readonly { node: GraphNode; depth: number }[],
  projects: ReadonlyMap<string, string>,
): string {
  const rows = [`● ${line(root, projects)}`];
  for (const [i, it] of items.entries()) {
    const last = (items[i + 1]?.depth ?? 0) < it.depth;
    rows.push(`${'│  '.repeat(it.depth - 1)}${last ? '└─' : '├─'} ${line(it.node, projects)}`);
  }
  return ['```', ...rows, '```'].join('\n');
}
