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

/**
 * A model's pick for an uncertain call, kept apart from human decisions. It becomes an
 * `inferred` edge labelled as AI; a human decision always wins.
 */
export interface AiSuggestion {
  referenceId: string;
  /** One of the candidates the model was shown, or null for "none of these". */
  targetNodeId: string | null;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  /** Model id, or the MCP client that suggested it. */
  model: string;
  /** 'ai-check' when LinkMap asked a model; 'mcp-agent' when an agent such as Claude Code did. */
  producer: 'ai-check' | 'mcp-agent';
  /** Hash of what the model saw; the same input is not asked again. */
  inputHash: string;
  createdAt: string;
}

export interface AiUsage {
  /** YYYY-MM */
  month: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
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
  saveAiSuggestions(suggestions: readonly AiSuggestion[]): void;
  aiSuggestions(): Map<string, AiSuggestion>;
  addAiUsage(usage: AiUsage): void;
  aiUsage(month: string): AiUsage;
  decisions(): Map<string, UserDecision>;

  /** Agent actions waiting for a person's approval, oldest first. */
  pendingActions(): PendingAction[];
  addPendingAction(action: PendingAction): void;
  /** Removes it (approved and run, or declined). Returns it, or undefined if already gone. */
  takePendingAction(id: string): PendingAction | undefined;

  /** External hosts whose calls are not worth reviewing, e.g. analytics. */
  ignoredHosts(): string[];
  setHostIgnored(host: string, ignored: boolean): void;

  stats(): GraphStats;
  /**
   * Changes whenever the stored data changes, from this connection or another process
   * (for example `linkmap mcp` started by an agent). Compare values; the number has no meaning.
   */
  changeMark(): string;
  close(): void;
}

/** An agent action that changes something, held until a person approves it. */
export interface PendingAction {
  id: string;
  kind: 'edit_file' | 'create_file' | 'decide_link';
  /** One line a person can read: what will change. */
  summary: string;
  /** The tool arguments needed to run it later. */
  payload: Record<string, unknown>;
  /** Which agent asked, e.g. "claude-code". */
  requestedBy: string;
  createdAt: string;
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
