import type {
  ApiError,
  GraphNode,
  GraphView,
  ImpactResponse,
  NodeDetail,
  Project,
  ReviewItem,
  ScanResponse,
  TraceResponse,
  WorkspaceResponse,
} from '@linkmap/api-contract';

const PREFIX = '/api/v1';
const TOKEN_KEY = 'linkmap.token';

/**
 * The daemon hands out its session key in the URL fragment (#token=...).
 * Keep it for this tab and remove it from the address bar.
 */
export function captureToken(): string | null {
  const match = /(?:^|[#&])token=([\w-]+)/.exec(window.location.hash);
  if (match?.[1]) {
    sessionStorage.setItem(TOKEN_KEY, match[1]);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = sessionStorage.getItem(TOKEN_KEY) ?? '';
  const response = await fetch(PREFIX + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => ({}))) as T | ApiError;
  if (!response.ok) {
    const error = data as ApiError;
    throw new ApiFailure(
      response.status,
      error.error ?? 'unknown',
      error.message ?? response.statusText,
    );
  }
  return data as T;
}

const q = encodeURIComponent;

export const api = {
  workspace: () => call<WorkspaceResponse>('GET', '/workspace'),
  addProject: (path: string) => call<Project>('POST', '/projects', { path }),
  removeProject: (id: string) => call<void>('DELETE', `/projects/${q(id)}`),
  projectNodes: (id: string) => call<GraphNode[]>('GET', `/projects/${q(id)}/nodes`),
  scan: () => call<ScanResponse>('POST', '/scan'),
  search: (text: string) => call<GraphNode[]>('GET', `/search?q=${q(text)}&limit=12`),
  node: (id: string) => call<NodeDetail>('GET', `/nodes/${q(id)}`),
  impact: (id: string) => call<ImpactResponse>('GET', `/nodes/${q(id)}/impact`),
  trace: (from: string, to: string) =>
    call<TraceResponse>('GET', `/trace?from=${q(from)}&to=${q(to)}`),
  graph: (focus?: string) =>
    call<GraphView>('GET', focus ? `/graph?focus=${q(focus)}&depth=3` : '/graph'),
  review: () => call<ReviewItem[]>('GET', '/review'),
  decide: (referenceId: string, targetNodeId: string | null) =>
    call<void>('POST', '/decisions', { referenceId, targetNodeId }),
};
