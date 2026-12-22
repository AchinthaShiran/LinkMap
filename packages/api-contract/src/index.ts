/**
 * Shapes exchanged between the daemon and its clients (web UI, editor extensions).
 * Request bodies are validated with Zod on the server; responses are plain types.
 */
import type {
  Confidence,
  EdgeKind,
  Evidence,
  GraphEdge,
  GraphNode,
  GraphStats,
  LinkCandidate,
  Project,
} from '@linkmap/domain';
import { z } from 'zod';

export type { Confidence, EdgeKind, Evidence, GraphEdge, GraphNode, GraphStats, Project };

export const API_PREFIX = '/api/v1';

// ---- requests ----

export const AddProjectBody = z.object({ path: z.string().min(1).max(4096) });
export type AddProjectBody = z.infer<typeof AddProjectBody>;

export const DecisionBody = z.object({
  referenceId: z.string().min(1).max(64),
  /** null rejects every suggested match. */
  targetNodeId: z.string().min(1).max(64).nullable(),
});
export type DecisionBody = z.infer<typeof DecisionBody>;

export const SearchQuery = z.object({
  q: z.string().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const TraceQuery = z.object({
  from: z.string().min(1).max(64),
  to: z.string().min(1).max(64),
});

export const GraphQuery = z.object({
  /** Centre node; omit for the system overview. */
  focus: z.string().min(1).max(64).optional(),
  depth: z.coerce.number().int().min(1).max(4).default(2),
});

// ---- responses ----

export interface WorkspaceResponse {
  name: string;
  projects: Project[];
  stats: GraphStats;
  scanning: boolean;
}

export interface ScanResponse {
  indexed: number;
  unchanged: number;
  removed: number;
  errors: { projectId: string; path: string; message: string }[];
  syntaxErrors: { projectId: string; path: string }[];
  durationMs: number;
}

export interface RelatedNode {
  edge: GraphEdge;
  node: GraphNode;
  evidence: Evidence[];
}

export interface NodeDetail {
  node: GraphNode;
  project: Project | undefined;
  dependsOn: RelatedNode[];
  usedBy: RelatedNode[];
}

/** A view for the canvas. Project nodes appear only in the system overview. */
export interface GraphView {
  nodes: GraphNode[];
  edges: (GraphEdge & { count?: number })[];
  focus?: string;
}

export interface ImpactItem {
  node: GraphNode;
  depth: number;
  confidence: Confidence;
}

export interface ImpactResponse {
  node: GraphNode;
  items: ImpactItem[];
}

export interface TraceResponse {
  steps: { node: GraphNode; via?: GraphEdge }[] | null;
}

export interface ReviewItem {
  referenceId: string;
  status: 'unresolved' | 'inferred';
  from: GraphNode | undefined;
  method?: string;
  url: string;
  location: { projectId: string; path: string; startLine: number };
  snippet: string;
  rationale?: string;
  candidates: (LinkCandidate & { node: GraphNode | undefined })[];
}

export interface ApiError {
  error: string;
  message: string;
}
