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

/** Links from one repository to another, for the overview's line between them. */
export const LinksQuery = z.object({
  from: z.string().min(1).max(64),
  to: z.string().min(1).max(64),
});

export const CreateWorkspaceBody = z.object({ name: z.string().trim().min(1).max(80) });

export const IgnoreHostBody = z.object({
  host: z.string().trim().min(1).max(253),
  ignored: z.boolean().default(true),
});

export const FolderQuery = z.object({ path: z.string().max(4096).optional() });

// ---- responses ----

export interface WorkspaceSummary {
  id: string;
  name: string;
  path: string;
  /** Created by LinkMap under ~/.linkmap; removing it deletes the folder. */
  managed: boolean;
  /** The folder or database no longer exists. */
  missing: boolean;
  projects: Project[];
  stats?: GraphStats;
  /** HTTP calls still waiting for a person (unresolved + inferred). */
  toCheck: number;
}

export interface FolderListing {
  /** Null at the top level (drives on Windows, / elsewhere). */
  path: string | null;
  parent: string | null;
  home: string;
  folders: { name: string; path: string; isRepo: boolean }[];
}

export interface FolderInspection {
  path: string;
  name: string;
  /** e.g. ["node", "react-app"]; empty when no supported framework was found. */
  types: string[];
  isRepo: boolean;
}

/** Frameworks LinkMap understands, shown when detection finds nothing. */
export const SUPPORTED_FRAMEWORKS = [
  { type: 'react-app', label: 'React (fetch, axios)', role: 'frontend' },
  { type: 'express-service', label: 'Express', role: 'backend' },
  { type: 'fastapi-service', label: 'FastAPI', role: 'backend' },
  { type: 'retrofit-client', label: 'Android (Kotlin, Java, Retrofit)', role: 'app' },
  { type: 'jvm', label: 'Kotlin and Java (HttpURLConnection, OkHttp, Ktor)', role: 'client' },
] as const;

export interface WorkspaceResponse {
  id: string;
  name: string;
  ignoredHosts: string[];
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

/** One link between two repositories, with both ends. */
export interface CrossLink {
  edge: GraphEdge;
  from: GraphNode;
  to: GraphNode;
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
  /** External host of the call, if any; lets a person ignore a whole service. */
  host?: string;
  /** Loose matches for a person to choose from when nothing matched. */
  suggestions: { node: GraphNode; score: number }[];
}

export interface ApiError {
  error: string;
  message: string;
}
