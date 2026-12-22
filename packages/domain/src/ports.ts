import type { FileFacts, Reference } from './facts.js';
import type {
  Confidence,
  EdgeKind,
  Evidence,
  GraphEdge,
  GraphNode,
  NodeKind,
  Project,
  Workspace,
} from './model.js';

export type Direction = 'out' | 'in';

export interface UserDecision {
  referenceId: string;
  /** Target node chosen by the user, or null when the user rejected all matches. */
  targetNodeId: string | null;
  decidedAt: string;
}

export interface LinkCandidate {
  referenceId: string;
  targetNodeId: string;
  score: number;
  rationale: string;
}

/** Storage port. The SQLite adapter lives in @linkmap/graph-store. */
export interface GraphRepository {
  getWorkspace(): Workspace | undefined;
  createWorkspace(name: string): Workspace;

  upsertProject(project: Project): void;
  listProjects(): Project[];
  getProject(id: string): Project | undefined;
  removeProject(id: string): void;

  /** Content hash last indexed for each file of a project. */
  fileHashes(projectId: string): Map<string, string>;
  /** Replaces everything previously extracted from this file. */
  replaceFileFacts(facts: FileFacts): void;
  removeFile(projectId: string, path: string): void;

  allReferences(): Reference[];
  /** Replaces all linker output (edges from references, evidence, candidates). */
  replaceLinks(links: LinkResult): void;

  getNode(id: string): GraphNode | undefined;
  findNodes(query: NodeQuery): GraphNode[];
  searchNodes(text: string, limit: number): GraphNode[];
  edgesOf(nodeId: string, direction: Direction, kinds?: EdgeKind[]): GraphEdge[];
  evidenceFor(edgeId: string): Evidence[];
  candidatesFor(referenceId: string): LinkCandidate[];
  unresolvedReferences(): Reference[];

  saveDecision(decision: UserDecision): void;
  decisions(): Map<string, UserDecision>;

  /** External hosts whose calls are not worth reviewing, e.g. analytics. */
  ignoredHosts(): string[];
  setHostIgnored(host: string, ignored: boolean): void;

  stats(): GraphStats;
  close(): void;
}

export interface NodeQuery {
  kind?: NodeKind;
  projectId?: string;
  name?: string;
  limit?: number;
}

export interface LinkResult {
  edges: GraphEdge[];
  evidence: Evidence[];
  candidates: LinkCandidate[];
  /** References that produced no edge at all. */
  unresolvedReferenceIds: string[];
  /** Props the linker works out across files, e.g. an endpoint's full path. Merged into nodes. */
  derivedProps: { nodeId: string; props: Record<string, unknown> }[];
}

export interface GraphStats {
  projects: number;
  files: number;
  nodes: number;
  edges: number;
  byConfidence: Partial<Record<Confidence, number>>;
  /** Links whose two ends sit in different repositories. */
  crossProject: number;
  unresolved: number;
  /** When any file was last indexed; undefined before the first scan. */
  lastIndexedAt?: string;
}
