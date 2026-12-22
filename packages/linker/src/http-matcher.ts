import type { HttpCallReference } from '@linkmap/domain';
import { type NormalizedPath, normalizePath, WILDCARD } from './paths.js';

export interface EndpointTarget {
  nodeId: string;
  method: string;
  path: string;
}

export interface HttpMatch {
  target: EndpointTarget;
  score: number;
  rationale: string;
}

/** Score multipliers. Tuned against fixtures/ (see ADR-0004). */
const WEIGHTS = {
  endpointParamForLiteral: 0.97, // /orders/new called, route is /orders/:id
  literalForCallParam: 0.7, // /orders/{} called, route is /orders/new
  unknownMethod: 0.85,
  suffixOnly: 0.6, // call has an unknown base hiding a prefix
};

export const THRESHOLDS = { detected: 0.75, candidate: 0.4, clearMargin: 0.1 };

/** Ranks every endpoint the call could reach, best first. Only scores >= candidate are kept. */
export function matchHttpCall(
  ref: HttpCallReference,
  endpoints: readonly EndpointTarget[],
): HttpMatch[] {
  const call = normalizePath(ref.url);
  const matches: HttpMatch[] = [];
  for (const target of endpoints) {
    const match = scorePair(ref, call, target);
    if (match && match.score >= THRESHOLDS.candidate) matches.push(match);
  }
  return matches.sort((a, b) => b.score - a.score);
}

function scorePair(
  ref: HttpCallReference,
  call: NormalizedPath,
  target: EndpointTarget,
): HttpMatch | undefined {
  if (call.externalHost) return undefined;

  let methodFactor = 1;
  if (!ref.method) methodFactor = WEIGHTS.unknownMethod;
  else if (target.method !== '*' && target.method !== ref.method) return undefined;

  const route = normalizePath(target.path).segments;
  const notes: string[] = [];
  let segmentScore: number | undefined;

  if (call.segments.length === route.length) {
    segmentScore = compareSegments(call.segments, route, notes);
  } else if (call.segments.length > 0 && call.segments.length < route.length) {
    // The call's base is unknown, so it may hide a prefix such as /api.
    const tail = route.slice(route.length - call.segments.length);
    const s = compareSegments(call.segments, tail, notes);
    if (s !== undefined) {
      segmentScore = s * WEIGHTS.suffixOnly;
      notes.push(`matched only the last ${call.segments.length} segment(s)`);
    }
  }
  if (segmentScore === undefined) return undefined;
  if (methodFactor < 1) notes.push('method unknown');

  const score = round(segmentScore * methodFactor);
  const method = ref.method ?? '?';
  const detail = notes.length ? `; ${notes.join(', ')}` : '';
  return {
    target,
    score,
    rationale: `${method} ${ref.url} matches ${target.method} ${target.path} (score ${score}${detail})`,
  };
}

function compareSegments(call: string[], route: string[], notes: string[]): number | undefined {
  let score = 1;
  for (let i = 0; i < call.length; i++) {
    const c = call[i];
    const r = route[i];
    if (c === r) continue;
    if (r === WILDCARD) {
      score *= WEIGHTS.endpointParamForLiteral;
    } else if (c === WILDCARD) {
      score *= WEIGHTS.literalForCallParam;
      notes.push(`dynamic segment matched literal "${r}"`);
    } else {
      return undefined;
    }
  }
  return score;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
