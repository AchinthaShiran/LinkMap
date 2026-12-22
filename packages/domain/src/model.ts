/** Kinds of things that can appear in the graph. Extend, never rename: values are stored. */
export const NODE_KINDS = [
  'project',
  'file',
  'function',
  'class',
  'component',
  'endpoint',
  'external_service',
] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const EDGE_KINDS = [
  'contains',
  'imports',
  'calls',
  'renders',
  'http_calls',
  'implements_endpoint',
] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

/**
 * How sure we are that an edge exists, strongest first.
 * See product description section 4.4.
 */
export const CONFIDENCE_ORDER = [
  'confirmed',
  'observed',
  'detected',
  'inferred',
  'unresolved',
] as const;
export type Confidence = (typeof CONFIDENCE_ORDER)[number];

export function strongerConfidence(a: Confidence, b: Confidence): Confidence {
  return CONFIDENCE_ORDER.indexOf(a) <= CONFIDENCE_ORDER.indexOf(b) ? a : b;
}

export function weakerConfidence(a: Confidence, b: Confidence): Confidence {
  return strongerConfidence(a, b) === a ? b : a;
}

export interface SourceLocation {
  projectId: string;
  /** Path relative to the project root, always with forward slashes. */
  path: string;
  startLine: number;
  endLine: number;
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  rootPath: string;
  /** Detected types such as "react-app" or "express-service". */
  types: string[];
}

export interface GraphNode {
  id: string;
  projectId: string;
  kind: NodeKind;
  name: string;
  qualifiedName: string;
  location?: SourceLocation;
  props: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  src: string;
  dst: string;
  kind: EdgeKind;
  confidence: Confidence;
  props: Record<string, unknown>;
}

export type EvidenceSource = 'static' | 'contract' | 'manual' | 'runtime' | 'ai';

export interface Evidence {
  id: string;
  edgeId: string;
  /** The extracted reference this evidence came from; used to confirm or reject it. */
  referenceId?: string;
  source: EvidenceSource;
  /** Which extractor or linker rule produced it, e.g. "linker/http@1". */
  producer: string;
  location?: SourceLocation;
  snippet?: string;
  /** 0..1 match score. */
  score: number;
  rationale: string;
  observedAt: string;
}
