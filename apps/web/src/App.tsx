import type {
  GraphNode,
  GraphView,
  Project,
  ScanResponse,
  TraceResponse,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { useMemo, useState } from 'react';
import {
  ApiFailure,
  api,
  useWorkspace,
  WorkspaceContext,
  type WorkspaceContextValue,
  workspaceApi,
} from './api';
import { AskView } from './components/AskView';
import { AssistantSettings } from './components/AssistantSettings';
import { Home } from './components/Home';
import { ImpactPanel } from './components/ImpactPanel';
import { LinksPanel } from './components/LinksPanel';
import { MapCanvas } from './components/MapCanvas';
import { Rail, type View } from './components/Rail';
import { ReviewPanel } from './components/ReviewPanel';
import { SearchBox } from './components/SearchBox';
import { StationPanel } from './components/StationPanel';
import { KIND_LABEL, lineColour, plural, timeAgo, title } from './format';
import { useLiveChanges } from './live';
import { navigate, useLocation } from './router';

type Panel =
  | { type: 'detail'; nodeId: string }
  | { type: 'impact'; nodeId: string }
  | { type: 'project'; projectId: string }
  | { type: 'links'; from: string; to: string }
  | null;

interface Route {
  from: GraphNode;
  to: GraphNode;
  result: TraceResponse;
}

export function App() {
  const location = useLocation();
  if (location.page === 'settings') {
    return (
      <div className="shell home-shell">
        <Topbar />
        <AssistantSettings />
      </div>
    );
  }
  return location.page === 'home' ? (
    <div className="shell home-shell">
      <Topbar />
      <Home />
    </div>
  ) : (
    <WorkspaceView key={location.id} id={location.id} />
  );
}

function WorkspaceView({ id }: { id: string }) {
  const context = useMemo<WorkspaceContextValue>(
    () => ({ id, api: workspaceApi(id), key: (...parts) => ['ws', id, ...parts] }),
    [id],
  );
  return (
    <WorkspaceContext.Provider value={context}>
      <WorkspacePage />
    </WorkspaceContext.Provider>
  );
}

function WorkspacePage() {
  const ws = useWorkspace();
  const client = useQueryClient();
  const [view, setView] = useState<View>('map');
  const [focus, setFocus] = useState<GraphNode | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [traceFrom, setTraceFrom] = useState<GraphNode | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [lastScan, setLastScan] = useState<ScanResponse | null>(null);

  const liveKey = useMemo(() => ws.key(), [ws]);
  const liveNote = useLiveChanges(ws.api, liveKey);
  const workspace = useQuery({ queryKey: ws.key('workspace'), queryFn: ws.api.workspace });
  const graph = useQuery({
    queryKey: ws.key('graph', focus?.id ?? 'system'),
    queryFn: () => ws.api.graph(focus?.id),
    enabled: workspace.isSuccess,
  });
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ws.key() }),
      client.invalidateQueries({ queryKey: ['workspaces'] }),
    ]);
  const scan = useMutation({
    mutationFn: ws.api.scan,
    onSuccess: (result) => {
      setLastScan(result);
      return refresh();
    },
  });

  const select = (node: GraphNode) => {
    setView('map');
    setRoute(null);
    if (node.kind === 'project') {
      setPanel({ type: 'project', projectId: node.id });
      return;
    }
    setFocus(node);
    setPanel({ type: 'detail', nodeId: node.id });
  };

  const traceTo = async (to: GraphNode) => {
    if (!traceFrom) return;
    const result = await ws.api.trace(traceFrom.id, to.id);
    setRoute({ from: traceFrom, to, result });
    setTraceFrom(null);
    setPanel({ type: 'detail', nodeId: to.id });
  };

  // A traced route replaces the map with just the stations on it.
  const shownView = useMemo<GraphView | undefined>(() => {
    if (route?.result.steps) {
      const steps = route.result.steps;
      return {
        nodes: steps.map((s) => s.node),
        edges: steps.flatMap((s) => (s.via ? [s.via] : [])),
      };
    }
    return graph.data;
  }, [route, graph.data]);

  if (workspace.isError) return <Unavailable error={workspace.error} />;
  if (!workspace.data) return <p className="map-empty">Opening the workspace…</p>;
  const data = workspace.data;
  const projects = data.projects;

  const caption = route
    ? route.result.steps
      ? `Route from ${title(route.from)} to ${title(route.to)}`
      : `No route from ${title(route.from)} to ${title(route.to)}`
    : focus
      ? `Around ${title(focus)}`
      : 'All repositories';

  return (
    <div className="shell">
      <Topbar current={data.name}>
        <SearchBox onSelect={select} />
        <span className="spacer" />
        <span className="live-note" role="status" aria-live="polite">
          {liveNote}
        </span>
        <ScanStatus
          running={scan.isPending}
          result={lastScan}
          error={scan.error}
          lastIndexedAt={data.stats.lastIndexedAt}
          toCheck={data.stats.unresolved + (data.stats.byConfidence.inferred ?? 0)}
          onDismiss={() => setLastScan(null)}
        />
        <button
          type="button"
          className="button"
          disabled={scan.isPending || projects.length === 0}
          onClick={() => scan.mutate()}
        >
          {scan.isPending ? 'Scanning…' : 'Scan again'}
        </button>
      </Topbar>

      <Rail
        workspace={data}
        view={view}
        onView={setView}
        selectedProjectId={panel?.type === 'project' ? panel.projectId : null}
        onSelectProject={(projectId) => {
          setView('map');
          setPanel({ type: 'project', projectId });
        }}
        onAdded={() => void refresh()}
      />

      <AskView hidden={view !== 'ask'} workspaceName={data.name} />

      <main className="map" aria-label="Map" hidden={view === 'ask'}>
        {projects.length === 0 ? (
          <div className="map-empty">
            <h1>Add the repositories of {data.name}</h1>
            <p>
              Use <strong>Add a repository</strong> on the left. Add the frontend and the backend of
              the same system, and LinkMap draws the calls between them.
            </p>
          </div>
        ) : (
          <>
            <div className="map-caption">
              <h1>{caption}</h1>
              {!focus && !route && !traceFrom && data.stats.crossProject > 0 && (
                <span className="muted">Select a line to list the calls behind it.</span>
              )}
              {(focus || route) && (
                <button
                  type="button"
                  className="button quiet"
                  onClick={() => {
                    setFocus(null);
                    setRoute(null);
                  }}
                >
                  Show all repositories
                </button>
              )}
              {traceFrom && (
                <span className="muted">
                  Choose where the route from {title(traceFrom)} ends.{' '}
                  <button type="button" className="button quiet" onClick={() => setTraceFrom(null)}>
                    Cancel
                  </button>
                </span>
              )}
            </div>
            {shownView && (
              <ReactFlowProvider>
                <MapCanvas
                  view={shownView}
                  projects={projects}
                  selectedId={
                    panel?.type === 'detail' || panel?.type === 'impact' ? panel.nodeId : null
                  }
                  highlight={null}
                  onSelect={(n) =>
                    traceFrom && n.kind !== 'project' ? void traceTo(n) : select(n)
                  }
                  onSelectLink={(from, to) => setPanel({ type: 'links', from, to })}
                />
              </ReactFlowProvider>
            )}
            <Legend />
          </>
        )}
      </main>

      {view !== 'ask' && (view === 'review' || panel) && (
        <aside className="panel" aria-label="Details">
          {view === 'review' ? (
            <ReviewPanel onSelect={select} />
          ) : panel?.type === 'detail' ? (
            <StationPanel
              nodeId={panel.nodeId}
              projects={projects}
              traceFrom={traceFrom}
              onSelect={select}
              onShowImpact={(n) => setPanel({ type: 'impact', nodeId: n.id })}
              onStartTrace={setTraceFrom}
              onTraceTo={(n) => void traceTo(n)}
            />
          ) : panel?.type === 'impact' ? (
            <ImpactPanel
              nodeId={panel.nodeId}
              projects={projects}
              onSelect={select}
              onClose={() => setPanel({ type: 'detail', nodeId: panel.nodeId })}
            />
          ) : panel?.type === 'links' ? (
            <LinksPanel from={panel.from} to={panel.to} projects={projects} onSelect={select} />
          ) : panel?.type === 'project' ? (
            <ProjectPanel projectId={panel.projectId} projects={projects} onSelect={select} />
          ) : null}
        </aside>
      )}
    </div>
  );
}

/** Wordmark (back to the workspace list) and, inside a workspace, the switcher. */
function Topbar(props: { current?: string; children?: React.ReactNode }) {
  const location = useLocation();
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const currentId = location.page === 'workspace' ? location.id : '';
  return (
    <header className="topbar">
      <a
        className="wordmark"
        href="/"
        onClick={(e) => {
          e.preventDefault();
          navigate({ page: 'home' });
        }}
      >
        <Wordmark />
        LinkMap
      </a>
      {props.current !== undefined && (
        <label className="switcher">
          <span className="visually-hidden">Workspace</span>
          <select
            value={currentId}
            onChange={(e) =>
              navigate(
                e.target.value === ''
                  ? { page: 'home' }
                  : { page: 'workspace', id: e.target.value },
              )
            }
          >
            {(workspaces.data ?? [])
              .filter((w) => !w.missing)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            {!workspaces.data?.some((w) => w.id === currentId) && (
              <option value={currentId}>{props.current}</option>
            )}
            <option value="">All workspaces…</option>
          </select>
        </label>
      )}
      {props.children}
      {props.current === undefined && <span className="spacer" />}
      <button
        type="button"
        className="link-button topbar-link"
        aria-current={location.page === 'settings' ? 'page' : undefined}
        onClick={() => navigate({ page: 'settings' })}
      >
        Assistant
      </button>
    </header>
  );
}

/** While scanning: progress. After: what the scan found. Otherwise: how fresh the map is. */
function ScanStatus(props: {
  running: boolean;
  result: ScanResponse | null;
  error: Error | null;
  lastIndexedAt: string | undefined;
  toCheck: number;
  onDismiss(): void;
}) {
  let text: React.ReactNode;
  if (props.running) text = 'Reading changed files and linking…';
  else if (props.error)
    text = <span className="form-error">Scan failed: {props.error.message}</span>;
  else if (props.result) {
    const r = props.result;
    const problems = r.errors.length + r.syntaxErrors.length;
    text = (
      <>
        Scan finished: {plural(r.indexed, 'file')} read
        {r.removed > 0 ? `, ${r.removed} removed` : ''}.{' '}
        {props.toCheck > 0 ? `${plural(props.toCheck, 'link')} to check.` : 'Nothing to check.'}
        {problems > 0 && (
          <span className="form-error"> {plural(problems, 'file')} could not be read fully.</span>
        )}{' '}
        <button type="button" className="link-button" onClick={props.onDismiss}>
          Dismiss
        </button>
      </>
    );
  } else {
    text = props.lastIndexedAt ? `Scanned ${timeAgo(props.lastIndexedAt)}` : 'Not scanned yet';
  }
  return (
    <span className="scan-status muted" aria-live="polite">
      {text}
    </span>
  );
}

function ProjectPanel(props: {
  projectId: string;
  projects: readonly Project[];
  onSelect(node: GraphNode): void;
}) {
  const { projects } = props;
  const ws = useWorkspace();
  const nodes = useQuery({
    queryKey: ws.key('project-nodes', props.projectId),
    queryFn: () => ws.api.projectNodes(props.projectId),
  });
  const project = projects.find((p) => p.id === props.projectId);
  const groups = ['endpoint', 'component', 'function', 'class'].map((kind) => ({
    kind,
    nodes: (nodes.data ?? []).filter((n) => n.kind === kind),
  }));
  return (
    <>
      <header>
        <span className="kind">Repository</span>
        <h2 style={{ color: lineColour(props.projectId, projects) }}>{project?.name}</h2>
        <span className="path">{project?.rootPath}</span>
      </header>
      {groups
        .filter((g) => g.nodes.length > 0)
        .map((g) => (
          <section key={g.kind}>
            <h3>
              {KIND_LABEL[g.kind]}s <span className="count">{g.nodes.length}</span>
            </h3>
            <ul className="connections">
              {g.nodes.slice(0, 50).map((n) => (
                <li key={n.id}>
                  <button type="button" className="link-button" onClick={() => props.onSelect(n)}>
                    <span className="station-name">{title(n)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}

function Legend() {
  return (
    <div className="legend">
      <span>
        <svg width="28" height="6" aria-hidden="true">
          <line x1="0" y1="3" x2="28" y2="3" stroke="#1d2a33" strokeWidth="3" />
        </svg>
        Found in code
      </span>
      <span>
        <svg width="28" height="6" aria-hidden="true">
          <line
            x1="0"
            y1="3"
            x2="28"
            y2="3"
            stroke="#1d2a33"
            strokeWidth="3"
            strokeDasharray="6 5"
          />
        </svg>
        Likely, needs a check
      </span>
      <span>
        <svg width="28" height="8" aria-hidden="true">
          <line x1="0" y1="4" x2="28" y2="4" stroke="#1d2a33" strokeWidth="5" />
        </svg>
        Confirmed
      </span>
    </div>
  );
}

function Wordmark() {
  return (
    <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden="true">
      <path
        d="M1 14 H9 L17 4 H25"
        fill="none"
        stroke="#0072B2"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M1 4 H9 L17 14 H25"
        fill="none"
        stroke="#E69F00"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="9" r="3.5" fill="#fff" stroke="#1d2a33" strokeWidth="2" />
    </svg>
  );
}

function Unavailable({ error }: { error: Error }) {
  const status = error instanceof ApiFailure ? error.status : 0;
  const [heading, body] =
    status === 401
      ? [
          'Open LinkMap from your terminal',
          'This page needs the link printed by `linkmap serve`. It carries a key that keeps other sites and programs out of your workspaces.',
        ]
      : status === 404
        ? ['This workspace no longer exists', 'It was removed from your list of workspaces.']
        : status === 410
          ? ['The folder of this workspace is gone', error.message]
          : [
              'LinkMap is not responding',
              `Check that \`linkmap serve\` is still running, then reload. (${error.message})`,
            ];
  return (
    <div className="map-empty">
      <h1>{heading}</h1>
      <p>{body}</p>
      {status !== 401 && status !== 0 && (
        <p>
          <button type="button" className="button" onClick={() => navigate({ page: 'home' })}>
            Go to your workspaces
          </button>
        </p>
      )}
    </div>
  );
}
