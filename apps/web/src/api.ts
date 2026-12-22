import type {
  ApiError,
  ApprovalResult,
  AssistantInfo,
  AssistantSettings,
  ChangeEvent,
  ChatEvent,
  ChatMessage,
  ClaudeCodeStatus,
  CrossLink,
  EditProposal,
  ExternalService,
  FolderInspection,
  FolderListing,
  GraphNode,
  GraphView,
  ImpactResponse,
  LinkCheckEvent,
  LinkCheckStatus,
  NodeDetail,
  PendingAction,
  Project,
  ReviewItem,
  ScanResponse,
  TraceResponse,
  WorkspaceResponse,
  WorkspaceSummary,
} from '@linkmap/api-contract';
import { createContext, useContext } from 'react';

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

/** Calls that are not tied to one workspace. */
export const api = {
  workspaces: () => call<WorkspaceSummary[]>('GET', '/workspaces'),
  createWorkspace: (name: string) => call<WorkspaceSummary>('POST', '/workspaces', { name }),
  removeWorkspace: (id: string) => call<void>('DELETE', `/workspaces/${q(id)}`),
  folders: (path?: string) =>
    call<FolderListing>('GET', path ? `/folders?path=${q(path)}` : '/folders'),
  inspectFolder: (path: string) =>
    call<FolderInspection>('GET', `/folders/inspect?path=${q(path)}`),
  assistant: () => call<AssistantInfo>('GET', '/assistant'),
  saveCredentials: (values: Record<string, string | null>) =>
    call<AssistantInfo>('PUT', '/assistant/credentials', { values }),
  claudeCode: () => call<ClaudeCodeStatus>('GET', '/assistant/claude-code'),
  connectClaudeCode: () => call<ClaudeCodeStatus>('POST', '/assistant/claude-code'),
  consoleLogin: () => call<{ started: boolean }>('POST', '/assistant/console-login'),
  saveAssistant: (settings: AssistantSettings) =>
    call<AssistantInfo>('PUT', '/assistant', settings),
};

/** Calls scoped to one workspace (ADR-0006). */
export function workspaceApi(id: string) {
  const w = `/w/${q(id)}`;
  return {
    workspace: () => call<WorkspaceResponse>('GET', `${w}/`),
    addProject: (path: string) => call<Project>('POST', `${w}/projects`, { path }),
    removeProject: (pid: string) => call<void>('DELETE', `${w}/projects/${q(pid)}`),
    projectNodes: (pid: string) => call<GraphNode[]>('GET', `${w}/projects/${q(pid)}/nodes`),
    scan: () => call<ScanResponse>('POST', `${w}/scan`),
    search: (text: string) => call<GraphNode[]>('GET', `${w}/search?q=${q(text)}&limit=12`),
    node: (nid: string) => call<NodeDetail>('GET', `${w}/nodes/${q(nid)}`),
    impact: (nid: string) => call<ImpactResponse>('GET', `${w}/nodes/${q(nid)}/impact`),
    trace: (from: string, to: string) =>
      call<TraceResponse>('GET', `${w}/trace?from=${q(from)}&to=${q(to)}`),
    graph: (focus?: string, depth = 2) =>
      call<GraphView>('GET', focus ? `${w}/graph?focus=${q(focus)}&depth=${depth}` : `${w}/graph`),
    review: () => call<ReviewItem[]>('GET', `${w}/review`),
    approvals: () => call<PendingAction[]>('GET', `${w}/approvals`),
    resolveApproval: (id: string, approve: boolean) =>
      call<ApprovalResult>('POST', `${w}/approvals/${q(id)}`, { approve }),
    external: () => call<ExternalService[]>('GET', `${w}/external`),
    links: (from: string, to: string) =>
      call<CrossLink[]>('GET', `${w}/links?from=${q(from)}&to=${q(to)}`),
    decide: (referenceId: string, targetNodeId: string | null) =>
      call<void>('POST', `${w}/decisions`, { referenceId, targetNodeId }),
    setHostIgnored: (host: string, ignored: boolean) =>
      call<void>('POST', `${w}/ignored-hosts`, { host, ignored }),
    applyEdit: (edit: Omit<EditProposal, 'id' | 'workspace'>) =>
      call<{ message: string }>('POST', `${w}/assistant/apply`, edit),
    chat: (messages: ChatMessage[], onEvent: (event: ChatEvent) => void, signal: AbortSignal) =>
      streamEvents(`${w}/assistant/chat`, { messages }, onEvent, signal),
    aiCheckStatus: () => call<LinkCheckStatus>('GET', `${w}/ai-check`),
    aiCheck: (onEvent: (event: LinkCheckEvent) => void, signal: AbortSignal) =>
      streamEvents(`${w}/ai-check`, undefined, onEvent, signal),
    /** Resolves when the stream ends; the caller reconnects. */
    changes: (onEvent: (event: ChangeEvent) => void, signal: AbortSignal) =>
      streamEvents(`${w}/changes`, undefined, onEvent, signal, 'GET'),
  };
}

/** Posts and reads the server-sent events until the stream ends. */
async function streamEvents<E>(
  path: string,
  body: unknown,
  onEvent: (event: E) => void,
  signal: AbortSignal,
  method: 'GET' | 'POST' = 'POST',
): Promise<void> {
  const token = sessionStorage.getItem(TOKEN_KEY) ?? '';
  const response = await fetch(PREFIX + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
  });
  if (!response.ok || !response.body) {
    const error = (await response.json().catch(() => ({}))) as Partial<ApiError>;
    throw new ApiFailure(
      response.status,
      error.error ?? 'unknown',
      error.message ?? response.statusText,
    );
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end = buffer.indexOf('\n\n');
    while (end !== -1) {
      const chunk = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (chunk.startsWith('data: ')) onEvent(JSON.parse(chunk.slice(6)) as E);
      end = buffer.indexOf('\n\n');
    }
  }
}

export type WorkspaceApi = ReturnType<typeof workspaceApi>;

export interface WorkspaceContextValue {
  id: string;
  api: WorkspaceApi;
  /** Query key scoped to this workspace, so caches never mix between workspaces. */
  key(...parts: unknown[]): unknown[];
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside a workspace view');
  return value;
}
