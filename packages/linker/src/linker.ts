import {
  type AiSuggestion,
  CONFIDENCE_ORDER,
  type Confidence,
  type Evidence,
  type GraphEdge,
  type GraphNode,
  type GraphRepository,
  type HttpCallReference,
  type LinkCandidate,
  type LinkResult,
  type Reference,
  type SymbolReference,
  stableId,
  type UserDecision,
} from '@linkmap/domain';
import { composeExpressPaths } from './express-routes.js';
import { composeFastapiPaths } from './fastapi-routes.js';
import { type EndpointTarget, matchHttpCall, THRESHOLDS } from './http-matcher.js';
import { NodeIndex } from './node-index.js';
import { joinPaths, normalizePath } from './paths.js';

const HTTP_PRODUCER = 'linker/http@1';
const SYMBOL_PRODUCER = 'linker/symbol@1';

export interface LinkInput {
  nodes: readonly GraphNode[];
  references: readonly Reference[];
  decisions: ReadonlyMap<string, UserDecision>;
  /** Model picks for uncertain calls; used only when no person has decided. */
  aiSuggestions?: ReadonlyMap<string, AiSuggestion>;
  /** Lower-case external hosts whose calls are dropped (neither linked nor unresolved). */
  ignoredHosts?: ReadonlySet<string>;
  now?: string;
}

/** Pure link pass: same input, same output. */
export function computeLinks(input: LinkInput): LinkResult {
  const now = input.now ?? new Date().toISOString();
  const index = new NodeIndex(input.nodes);
  const result = new LinkBuilder(now);

  const fullPaths = new Map([...composeExpressPaths(index), ...composeFastapiPaths(index)]);
  const endpoints: EndpointTarget[] = [];
  for (const node of index.endpoints) {
    const paths = fullPaths.get(node.id) ?? [String(node.props.localPath ?? node.name)];
    result.derivedProps.push({ nodeId: node.id, props: { fullPath: paths[0], fullPaths: paths } });
    for (const path of paths) {
      endpoints.push({ nodeId: node.id, method: String(node.props.method ?? '*'), path });
    }
  }

  const retrofitBases = retrofitBasePaths(index);
  for (const ref of input.references) {
    if (ref.type === 'symbol') linkSymbol(ref, index, result);
    else if (!isIgnoredHost(ref, input.ignoredHosts) && viaWrapper(ref, index))
      linkHttp(
        withRetrofitBase(ref, retrofitBases),
        endpoints,
        input.decisions.get(ref.id),
        result,
        input.aiSuggestions?.get(ref.id),
      );
  }
  return result.build();
}

/** Reads everything from the repository, links, and writes the result back. */
export function linkWorkspace(repository: GraphRepository): LinkResult {
  const links = computeLinks({
    nodes: repository.findNodes({}),
    references: repository.allReferences(),
    decisions: repository.decisions(),
    aiSuggestions: repository.aiSuggestions(),
    ignoredHosts: new Set(repository.ignoredHosts()),
  });
  repository.replaceLinks(links);
  return links;
}

const MAX_CANDIDATES = 5;
const AI_SCORE = { high: 0.8, medium: 0.65, low: 0.5 } as const;

/** Names shared with plugin-fw-retrofit (kept as strings so the linker does not depend on it). */
const RETROFIT_BASE_PROP = 'retrofitBasePaths';
const RETROFIT_RELATIVE = 'Retrofit baseUrl';

/**
 * Each project's Retrofit base path, e.g. "/api/v1/" from `.baseUrl("https://host/api/v1/")`.
 * Only used when the project sets exactly one, so a second client cannot skew every match.
 */
function retrofitBasePaths(index: NodeIndex): Map<string, string> {
  const found = new Map<string, Set<string>>();
  for (const file of index.allFileNodes()) {
    const paths = file.props[RETROFIT_BASE_PROP];
    if (!Array.isArray(paths)) continue;
    const set = found.get(file.projectId) ?? new Set<string>();
    for (const p of paths) set.add(String(p));
    found.set(file.projectId, set);
  }
  const bases = new Map<string, string>();
  for (const [projectId, set] of found) {
    const [only, ...others] = set;
    if (only !== undefined && others.length === 0) bases.set(projectId, only);
  }
  return bases;
}

function withRetrofitBase(
  ref: HttpCallReference,
  bases: ReadonlyMap<string, string>,
): HttpCallReference {
  if (ref.baseHint !== RETROFIT_RELATIVE) return ref;
  const base = bases.get(ref.location.projectId);
  return base ? { ...ref, url: joinPaths(base, ref.url) } : ref;
}

/**
 * Calls such as `apiFetch('/api/x')` only count when `apiFetch` resolves to a function marked
 * as an HTTP wrapper. Anything else (a helper that happens to take a path) is dropped quietly.
 */
function viaWrapper(ref: HttpCallReference, index: NodeIndex): boolean {
  if (!ref.via) return true;
  const { projectId, path } = ref.location;
  const file = ref.via.importedFrom
    ? index.resolveModule(projectId, path, ref.via.importedFrom)
    : path;
  if (!file) return false;
  return index.callableIn(projectId, file, ref.via.name)?.props.httpWrapper === true;
}

function isIgnoredHost(ref: HttpCallReference, hosts: ReadonlySet<string> | undefined): boolean {
  if (!hosts?.size) return false;
  const host = normalizePath(ref.url).externalHost?.toLowerCase();
  return host !== undefined && hosts.has(host);
}

function linkSymbol(ref: SymbolReference, index: NodeIndex, out: LinkBuilder): void {
  const { projectId, path } = ref.location;
  let target: GraphNode | undefined;
  let how: string;

  if (ref.importedFrom) {
    const file = index.resolveModule(projectId, path, ref.importedFrom);
    // Package imports (react, express, ...) are not part of the graph.
    if (!file) return;
    target = index.callableIn(projectId, file, ref.name);
    how = `imported from ${ref.importedFrom} (${file})`;
  } else {
    target = index.callableIn(projectId, path, ref.name);
    how = 'declared in the same file';
    if (!target && ref.scope === 'project') {
      target = index.uniqueCallable(projectId, ref.name, ref.receiverType);
      if (target) how = `the only ${ref.name} in the project (${target.location?.path})`;
    }
  }
  // Unknown names are library or global calls: not worth reporting as unresolved.
  if (!target || target.id === ref.fromNodeId) return;

  out.addEdge({
    src: ref.fromNodeId,
    dst: target.id,
    kind: ref.kind,
    confidence: 'detected',
    ref,
    producer: SYMBOL_PRODUCER,
    score: 1,
    rationale: `${ref.kind === 'renders' ? 'Renders' : 'Calls'} ${ref.name}, ${how}`,
  });
}

function linkHttp(
  ref: HttpCallReference,
  endpoints: readonly EndpointTarget[],
  decision: UserDecision | undefined,
  out: LinkBuilder,
  ai?: AiSuggestion,
): void {
  if (decision) {
    // The user rejected every match: neither an edge nor an open question.
    if (decision.targetNodeId === null) return;
    out.addEdge({
      src: ref.fromNodeId,
      dst: decision.targetNodeId,
      kind: 'http_calls',
      confidence: 'confirmed',
      ref,
      producer: 'user',
      source: 'manual',
      score: 1,
      rationale: `Confirmed by a user on ${decision.decidedAt}`,
      props: { method: ref.method, url: ref.url },
    });
    return;
  }

  // One endpoint can appear once per mount; keep its best path.
  const seen = new Set<string>();
  const matches = matchHttpCall(ref, endpoints).filter((m) =>
    seen.has(m.target.nodeId) ? false : seen.add(m.target.nodeId),
  );
  const [best, second] = matches;

  // A model chose one of the endpoints it was shown: a likely link, labelled as AI.
  if (ai?.targetNodeId && endpoints.some((e) => e.nodeId === ai.targetNodeId)) {
    const path = endpoints.find((e) => e.nodeId === ai.targetNodeId)?.path;
    out.addEdge({
      src: ref.fromNodeId,
      dst: ai.targetNodeId,
      kind: 'http_calls',
      confidence: 'inferred',
      ref,
      producer: ai.producer,
      source: 'ai',
      score: AI_SCORE[ai.confidence],
      rationale: `Suggested by ${ai.model} (${ai.confidence} confidence): ${ai.reason}`,
      props: { method: ref.method, url: ref.url, path, ai: true },
    });
    const options = matches.some((m) => m.target.nodeId === ai.targetNodeId)
      ? matches
      : [
          {
            target: { nodeId: ai.targetNodeId },
            score: AI_SCORE[ai.confidence],
            rationale: 'Suggested by AI',
          },
          ...matches,
        ];
    for (const m of options.slice(0, MAX_CANDIDATES)) {
      out.candidates.push({
        referenceId: ref.id,
        targetNodeId: m.target.nodeId,
        score: m.score,
        rationale: m.rationale,
      });
    }
    return;
  }

  if (!best) {
    out.unresolvedReferenceIds.push(ref.id);
    return;
  }

  const clearWinner = !second || best.score - second.score >= THRESHOLDS.clearMargin;
  const confidence: Confidence =
    best.score >= THRESHOLDS.detected && clearWinner ? 'detected' : 'inferred';

  out.addEdge({
    src: ref.fromNodeId,
    dst: best.target.nodeId,
    kind: 'http_calls',
    confidence,
    ref,
    producer: HTTP_PRODUCER,
    score: best.score,
    rationale: best.rationale,
    props: { method: ref.method, url: ref.url, path: best.target.path },
  });
  if (confidence === 'inferred') {
    // A handful is enough to choose from; long lists hide the right answer.
    for (const m of matches.slice(0, MAX_CANDIDATES)) {
      out.candidates.push({
        referenceId: ref.id,
        targetNodeId: m.target.nodeId,
        score: m.score,
        rationale: m.rationale,
      });
    }
  }
}

interface EdgeInput {
  src: string;
  dst: string;
  kind: GraphEdge['kind'];
  confidence: Confidence;
  ref: Reference;
  producer: string;
  source?: Evidence['source'];
  score: number;
  rationale: string;
  props?: Record<string, unknown>;
}

class LinkBuilder {
  private readonly edges = new Map<string, GraphEdge>();
  private readonly evidence: Evidence[] = [];
  readonly candidates: LinkCandidate[] = [];
  readonly unresolvedReferenceIds: string[] = [];
  readonly derivedProps: LinkResult['derivedProps'] = [];

  constructor(private readonly now: string) {}

  addEdge(e: EdgeInput): void {
    const id = stableId(e.kind, e.src, e.dst);
    const existing = this.edges.get(id);
    if (existing) {
      // Several call sites, one edge: keep the strongest classification.
      if (rank(e.confidence) < rank(existing.confidence)) existing.confidence = e.confidence;
    } else {
      this.edges.set(id, {
        id,
        src: e.src,
        dst: e.dst,
        kind: e.kind,
        confidence: e.confidence,
        props: e.props ?? {},
      });
    }
    this.evidence.push({
      id: stableId('evidence', id, e.ref.id),
      edgeId: id,
      referenceId: e.ref.id,
      source: e.source ?? 'static',
      producer: e.producer,
      location: e.ref.location,
      snippet: e.ref.snippet,
      score: e.score,
      rationale: e.rationale,
      observedAt: this.now,
    });
  }

  build(): LinkResult {
    return {
      edges: [...this.edges.values()],
      evidence: this.evidence,
      candidates: this.candidates,
      unresolvedReferenceIds: this.unresolvedReferenceIds,
      derivedProps: this.derivedProps,
    };
  }
}

function rank(c: Confidence): number {
  return CONFIDENCE_ORDER.indexOf(c);
}
