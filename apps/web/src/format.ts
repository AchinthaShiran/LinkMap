import type { Confidence, GraphNode, Project } from '@linkmap/api-contract';

/** Okabe-Ito colours: distinguishable with common colour-vision deficiencies. */
export const LINE_COLOURS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00'];

export function lineColour(projectId: string, projects: readonly Project[]): string {
  const i = projects.findIndex((p) => p.id === projectId);
  return LINE_COLOURS[Math.max(i, 0) % LINE_COLOURS.length] as string;
}

/** What a person would call the node: "POST /api/orders" rather than "POST /". */
export function title(node: GraphNode): string {
  if (node.kind === 'endpoint')
    return `${node.props.method} ${node.props.fullPath ?? node.props.localPath}`;
  return node.name;
}

export const KIND_LABEL: Record<string, string> = {
  project: 'Repository',
  file: 'File',
  function: 'Function',
  class: 'Class',
  component: 'Component',
  endpoint: 'Endpoint',
  external_service: 'External service',
};

export const EDGE_LABEL: Record<string, [outgoing: string, incoming: string]> = {
  calls: ['Calls', 'Called by'],
  renders: ['Renders', 'Rendered by'],
  imports: ['Imports', 'Imported by'],
  http_calls: ['Requests', 'Requested by'],
  implements_endpoint: ['Implements', 'Implemented by'],
  contains: ['Contains', 'Inside'],
};

export const CONFIDENCE_HELP: Record<Confidence, string> = {
  confirmed: 'Confirmed by someone on your team',
  observed: 'Seen at runtime',
  detected: 'Found directly in the code',
  inferred: 'A likely match that needs a check',
  unresolved: 'No matching endpoint found',
};

/** The last folder and file name, e.g. "data/ShopApi.kt:23"; deep Kotlin and Java paths stay readable. */
export function shortWhere(node: GraphNode): string {
  if (!node.location) return node.qualifiedName;
  const parts = node.location.path.split('/');
  return `${parts.slice(-2).join('/')}:${node.location.startLine}`;
}

export function where(node: GraphNode): string {
  return node.location ? `${node.location.path}:${node.location.startLine}` : node.qualifiedName;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 45) return 'just now';
  const units: [number, string][] = [
    [60 * 60 * 24, 'day'],
    [60 * 60, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, unit] of units) {
    const n = Math.round(seconds / size);
    if (n >= 1) return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
