import type { Confidence, GraphNode, Project } from '@linkmap/api-contract';

/** Okabe-Ito colours: distinguishable with common colour-vision deficiencies. */
export const LINE_COLOURS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00'];

export function lineColour(projectId: string, projects: readonly Project[]): string {
  const i = projects.findIndex((p) => p.id === projectId);
  return LINE_COLOURS[(i < 0 ? 0 : i) % LINE_COLOURS.length] as string;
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

export function where(node: GraphNode): string {
  return node.location ? `${node.location.path}:${node.location.startLine}` : node.qualifiedName;
}
