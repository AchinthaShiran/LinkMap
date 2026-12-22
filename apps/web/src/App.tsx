import type {
  GraphNode,
  GraphView,
  LiveStatus,
  Project,
  ScanResponse,
  TraceResponse,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiFailure,
  useWorkspace,
  WorkspaceContext,
  type WorkspaceContextValue,
  workspaceApi,
} from './api';
import { AccountPage } from './components/AccountPage';
import { ApprovalsView } from './components/ApprovalsView';
import { AskView } from './components/AskView';
import { AssistantSettings } from './components/AssistantSettings';
import { AuditView } from './components/AuditView';
import {
  type Command,
  CommandMenu,
  CommandTrigger,
  useCommandShortcut,
} from './components/CommandMenu';
import { Home } from './components/Home';
import { Icon } from './components/Icon';
import { LinksPanel } from './components/LinksPanel';
import { Loading, Spinner } from './components/Loading';
import { MapCanvas, type MapDirection } from './components/MapCanvas';
import { applyFilter, type MapFilter, MapToolbar } from './components/MapToolbar';
import type { View } from './components/Rail';
import { ReviewQueue } from './components/ReviewQueue';
import { ServicesView } from './components/ServicesView';
import { SetupGuide } from './components/SetupGuide';
import { Sidebar } from './components/Sidebar';
import { StationPanel } from './components/StationPanel';
import { TraceView } from './components/TraceView';
import { KIND_LABEL, lineColour, plural, timeAgo, title } from './format';
import { useLiveChanges } from './live';
import { navigate, useLocation } from './router';

type Panel =
  | { type: 'detail'; nodeId: string }
  | { type: 'project'; projectId: string }
  | { type: 'links'; from: string; to: string }
  | null;

/** One stop in the workspace history, for the Back button. */
interface Place {
  view: View;
  focus: GraphNode | null;
  panel: Panel;
  route: Route | null;
}

const VIEW_NAME: Record<View, string> = {
  map: 'the map',
  review: 'Review',
  approvals: 'Approvals',
  services: 'Outside services',
  trace: 'Trace',
  ask: 'Ask',
};

function placeKey(p: Place): string {
  return [p.view, p.focus?.id, JSON.stringify(p.panel), p.route?.to.id].join('|');
}

interface Route {
  from: GraphNode;
  to: GraphNode;
  result: TraceResponse;
}

export function App() {
  const location = useLocation();
  if (location.page === 'workspace') return <WorkspaceView key={location.id} id={location.id} />;
  return (
    <Frame>
      {location.page === 'settings' ? (
        <AssistantSettings />
      ) : location.page === 'audit' ? (
        <AuditView />
      ) : location.page === 'account' ? (
        <AccountPage />
      ) : (
        <Home />
      )}
    </Frame>
  );
}

/** Pages outside a workspace: sidebar, an optional command menu, and the page. */
function Frame(props: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const open = useCallback(() => setMenu(true), []);
  useCommandShortcut(open);
  const commands: Command[] = [
    { id: 'home', label: 'Go to workspaces', icon: 'home', run: () => navigate({ page: 'home' }) },
    {
      id: 'settings',
      label: 'Open AI and agents settings',
      icon: 'settings',
      run: () => navigate({ page: 'settings' }),
    },
  ];
  return (
    <div className="shell home-shell">
      <Sidebar />
      <div className="workarea">
        <main>{props.children}</main>
      </div>
      {menu && <CommandMenu commands={commands} onClose={() => setMenu(false)} />}
    </div>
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

const VIEWS: readonly View[] = ['map', 'review', 'approvals', 'services', 'trace', 'ask'];
const LAYOUT_KEY = 'linkmap-layout';

function savedLayout(): MapDirection {
  // `?layout=graph` (or right, down) wins over the saved choice.
  const value =
    new URLSearchParams(window.location.search).get('layout')?.toUpperCase() ??
    localStorage.getItem(LAYOUT_KEY);
  return value === 'DOWN' || value === 'GRAPH' ? value : 'RIGHT';
}

/** The base view plus expanded neighbourhoods, without duplicates. */
function mergeViews(base: GraphView, extra: readonly GraphView[]): GraphView {
  if (extra.length === 0) return base;
  const nodes = new Map(base.nodes.map((n) => [n.id, n]));
  const edges = new Map(base.edges.map((e) => [e.id, e]));
  for (const view of extra) {
    for (const n of view.nodes) if (!nodes.has(n.id)) nodes.set(n.id, n);
    for (const e of view.edges) if (!edges.has(e.id)) edges.set(e.id, e);
  }
  return { ...base, nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** `?view=review` opens a view directly, so links can point at the review queue. */
function initialView(): View {
  const wanted = new URLSearchParams(window.location.search).get('view');
  return VIEWS.find((v) => v === wanted) ?? 'map';
}

function WorkspacePage() {
  const ws = useWorkspace();
  const client = useQueryClient();
  const [view, setView] = useState<View>(initialView);
  const [focus, setFocus] = useState<GraphNode | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [traceFrom, setTraceFrom] = useState<GraphNode | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [lastScan, setLastScan] = useState<ScanResponse | null>(null);
  const [traceStart, setTraceStart] = useState<GraphNode | null>(null);
  const [guiding, setGuiding] = useState(false);
  const [depth, setDepth] = useState(3);
  const [direction, setDirectionState] = useState<MapDirection>(savedLayout);
  const setDirection = (next: MapDirection) => {
    localStorage.setItem(LAYOUT_KEY, next);
    setDirectionState(next);
  };
  // Neighbours added by double-clicking in the graph layout; cleared when the focus changes.
  const [expansions, setExpansions] = useState<GraphView[]>([]);
  const focusId = focus?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the focus changes
  useEffect(() => setExpansions([]), [focusId]);
  const [expanding, setExpanding] = useState<string | null>(null);
  const expand = (node: GraphNode) => {
    setExpanding(node.name);
    void ws.api
      .graph(node.id, 1)
      .then((more) => setExpansions((list) => [...list, more]))
      .catch(() => {})
      .finally(() => setExpanding(null));
  };
  const [filter, setFilter] = useState<MapFilter>({ kinds: null, uncertainOnly: false });
  // Back: each drill-down pushes where you were; the browser's back button pops it too.
  const trail = useRef<Place[]>([]);
  const [, setTrailSize] = useState(0);
  const here: Place = { view, focus, panel, route };
  const remember = () => {
    const last = trail.current.at(-1);
    if (last && placeKey(last) === placeKey(here)) return;
    trail.current = [...trail.current.slice(-49), here];
    setTrailSize(trail.current.length);
    window.history.pushState({ linkmapPlace: trail.current.length }, '');
  };
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (!e.isTrusted) return;
      const depth = typeof e.state?.linkmapPlace === 'number' ? e.state.linkmapPlace - 1 : 0;
      if (trail.current.length <= depth) return;
      const to = trail.current[depth];
      trail.current = trail.current.slice(0, depth);
      setTrailSize(depth);
      if (!to) return;
      setView(to.view);
      setFocus(to.focus);
      setPanel(to.panel);
      setRoute(to.route);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const previous = trail.current.at(-1);

  const [menu, setMenu] = useState(false);
  const openMenu = useCallback(() => setMenu(true), []);
  useCommandShortcut(openMenu);

  // `?focus=<node id>` opens the map centred on that item.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('focus');
    if (!id) return;
    ws.api
      .node(id)
      .then((detail) => {
        setFocus(detail.node);
        setPanel({ type: 'detail', nodeId: detail.node.id });
      })
      .catch(() => {});
  }, [ws]);

  const liveKey = useMemo(() => ws.key(), [ws]);
  const liveNote = useLiveChanges(ws.api, liveKey);
  const workspace = useQuery({ queryKey: ws.key('workspace'), queryFn: ws.api.workspace });
  const graph = useQuery({
    queryKey: ws.key('graph', focus?.id ?? 'system', depth),
    queryFn: () => ws.api.graph(focus?.id, depth),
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
    remember();
    setView('map');
    setRoute(null);
    if (node.kind === 'project') {
      setPanel({ type: 'project', projectId: node.id });
      return;
    }
    if (node.kind === 'external_service') {
      setView('services');
      return;
    }
    setFocus(node);
    setPanel({ type: 'detail', nodeId: node.id });
  };

  const traceTo = async (to: GraphNode) => {
    if (!traceFrom) return;
    const result = await ws.api.trace(traceFrom.id, to.id);
    remember();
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
    return graph.data && applyFilter(mergeViews(graph.data, expansions), filter);
  }, [route, graph.data, filter, expansions]);

  if (workspace.isError) return <Unavailable error={workspace.error} />;
  if (!workspace.data) {
    return (
      <div className="shell home-shell">
        <Sidebar />
        <div className="workarea">
          <main className="state" aria-busy="true">
            <div className="skeleton" style={{ width: '16rem', height: '1.5rem' }} />
            <div className="skeleton" style={{ width: '24rem', height: '1rem' }} />
          </main>
        </div>
      </div>
    );
  }
  const data = workspace.data;
  const projects = data.projects;
  const toCheck = data.stats.unresolved + (data.stats.byConfidence.inferred ?? 0);
  const showGuide =
    view === 'map' && (projects.length === 0 || !data.stats.lastIndexedAt || guiding);

  const caption = route
    ? route.result.steps
      ? `Route from ${title(route.from)} to ${title(route.to)}`
      : `No route from ${title(route.from)} to ${title(route.to)}`
    : focus
      ? `Around ${title(focus)}`
      : 'All repositories';

  const go = (next: View) => {
    if (next !== view) remember();
    setView(next);
    if (next !== 'map') setPanel(null);
  };
  const runScan = () => {
    if (!data.stats.lastIndexedAt) setGuiding(true);
    scan.mutate();
  };
  const commands: Command[] = [
    { id: 'map', label: 'Show the map', icon: 'map', run: () => go('map') },
    {
      id: 'review',
      label: 'Review links',
      icon: 'review',
      hint: toCheck > 0 ? `${toCheck} to check` : undefined,
      run: () => go('review'),
    },
    { id: 'approvals', label: 'Approvals', icon: 'shield', run: () => go('approvals') },
    { id: 'services', label: 'Outside services', icon: 'globe', run: () => go('services') },
    { id: 'trace', label: 'Trace a change', icon: 'trace', run: () => go('trace') },
    { id: 'ask', label: 'Ask about this workspace', icon: 'ask', run: () => go('ask') },
    { id: 'scan', label: 'Scan again', icon: 'scan', run: runScan },
    {
      id: 'settings',
      label: 'Open AI and agents settings',
      icon: 'settings',
      run: () => navigate({ page: 'settings' }),
    },
    { id: 'home', label: 'Switch workspace', icon: 'home', run: () => navigate({ page: 'home' }) },
  ].filter((c): c is Command => Boolean(c));

  return (
    <div className="shell">
      <Sidebar
        nav={{
          workspace: data,
          view,
          onView: go,
          selectedProjectId: panel?.type === 'project' ? panel.projectId : null,
          onSelectProject: (projectId) => {
            remember();
            setView('map');
            setPanel({ type: 'project', projectId });
          },
          onAdded: () => void refresh(),
        }}
      />

      <div className="workarea">
        <header className="toolbar">
          {previous && (
            <button
              type="button"
              className="button quiet back-button"
              onClick={() => window.history.back()}
              title="Go back (Alt+←)"
            >
              <Icon name="back" size={14} />
              Back to {describePlace(previous)}
            </button>
          )}
          <CommandTrigger onOpen={openMenu} />
          <span className="spacer" />
          {liveNote && (
            <span className="live-note" role="status">
              {liveNote}
            </span>
          )}
          <ScanStatus
            running={scan.isPending}
            result={showGuide ? null : lastScan}
            error={showGuide ? null : scan.error}
            lastIndexedAt={data.stats.lastIndexedAt}
            live={data.live}
            toCheck={toCheck}
            onDismiss={() => setLastScan(null)}
          />
          <button
            type="button"
            className="button quiet"
            disabled={scan.isPending || projects.length === 0}
            onClick={runScan}
          >
            {scan.isPending ? <Spinner /> : <Icon name="scan" size={14} />}
            {scan.isPending ? 'Scanning…' : 'Scan again'}
          </button>
        </header>

        <main aria-label={view === 'map' ? 'Map' : undefined}>
          <AskView hidden={view !== 'ask'} workspaceName={data.name} />
          {showGuide ? (
            <SetupGuide
              workspace={data}
              scanning={scan.isPending}
              scanError={scan.error}
              result={lastScan}
              onScan={runScan}
              onAdded={() => void refresh()}
              onFinish={(next) => {
                setGuiding(false);
                setLastScan(null);
                go(next);
              }}
            />
          ) : view === 'review' ? (
            <ReviewQueue projects={projects} workspaceName={data.name} onOpenNode={select} />
          ) : view === 'approvals' ? (
            <ApprovalsView />
          ) : view === 'services' ? (
            <ServicesView projects={projects} onOpenNode={select} />
          ) : view === 'trace' ? (
            <TraceView
              start={traceStart}
              projects={projects}
              onStart={setTraceStart}
              onShowOnMap={select}
            />
          ) : view === 'map' ? (
            <div className="map">
              <MapToolbar
                caption={caption}
                focused={Boolean(focus)}
                routed={Boolean(route)}
                depth={depth}
                onDepth={setDepth}
                direction={direction}
                onDirection={setDirection}
                filter={filter}
                onFilter={setFilter}
                onShowAll={() => {
                  remember();
                  setFocus(null);
                  setRoute(null);
                }}
                hint={
                  traceFrom ? (
                    <span className="muted">
                      Choose where the route from {title(traceFrom)} ends.{' '}
                      <button
                        type="button"
                        className="button quiet small"
                        onClick={() => setTraceFrom(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : !focus && !route && data.stats.crossProject > 0 ? (
                    <span className="muted">Select a line to list the calls behind it.</span>
                  ) : null
                }
              />
              {!shownView && graph.isPending && (
                <div className="map-loading">
                  <Loading label="Loading the map" />
                </div>
              )}
              {shownView && (graph.isFetching || expanding) && (
                <div className="map-loading corner">
                  <Loading
                    label={expanding ? `Adding what ${expanding} connects to` : 'Updating the map'}
                  />
                </div>
              )}
              {shownView && (
                <ReactFlowProvider>
                  <MapCanvas
                    view={shownView}
                    direction={direction}
                    onClear={() => setPanel(null)}
                    onExpand={expand}
                    projects={projects}
                    selectedId={panel?.type === 'detail' ? panel.nodeId : null}
                    highlight={null}
                    onSelect={(n) =>
                      traceFrom && n.kind !== 'project' ? void traceTo(n) : select(n)
                    }
                    onSelectLink={(from, to) => {
                      remember();
                      setPanel({ type: 'links', from, to });
                    }}
                  />
                </ReactFlowProvider>
              )}
              <Legend />
            </div>
          ) : null}
        </main>
      </div>

      {view === 'map' && !showGuide && panel && (
        <aside className="panel" aria-label="Details">
          <button
            type="button"
            className="button quiet small panel-close"
            onClick={() => setPanel(null)}
            aria-label="Close details"
          >
            <Icon name="close" size={14} />
          </button>
          {panel.type === 'detail' ? (
            <StationPanel
              nodeId={panel.nodeId}
              projects={projects}
              traceFrom={traceFrom}
              onSelect={select}
              onShowImpact={(n) => {
                setTraceStart(n);
                go('trace');
              }}
              onStartTrace={setTraceFrom}
              onTraceTo={(n) => void traceTo(n)}
            />
          ) : panel.type === 'links' ? (
            <LinksPanel from={panel.from} to={panel.to} projects={projects} onSelect={select} />
          ) : (
            <ProjectPanel projectId={panel.projectId} projects={projects} onSelect={select} />
          )}
        </aside>
      )}

      {menu && (
        <CommandMenu
          commands={commands}
          search={ws.api.search}
          searchKey={ws.key('search')}
          onPickNode={select}
          onClose={() => setMenu(false)}
        />
      )}
    </div>
  );
}

/** While scanning: progress. After: what the scan found. Otherwise: how fresh the map is. */
function ScanStatus(props: {
  running: boolean;
  result: ScanResponse | null;
  error: Error | null;
  lastIndexedAt: string | undefined;
  toCheck: number;
  live?: LiveStatus;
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
  const live = props.live;
  return (
    <span className="scan-status muted" aria-live="polite">
      {live?.watching && !props.running && (
        <span
          className={`live-badge${live.lastError ? ' failed' : ''}`}
          title={
            live.lastError
              ? `The last automatic update failed: ${live.lastError}`
              : `Watching ${plural(live.repositories, 'repository', 'repositories')}. The map updates a moment after you save a file.`
          }
        >
          <span className="live-dot" aria-hidden="true" />
          {live.lastError ? 'Live, update failed' : 'Live'}
        </span>
      )}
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
  const line = (stroke: string, width: number, dash?: string) => (
    <svg width="28" height="8" aria-hidden="true">
      <line
        x1="0"
        y1="4"
        x2="28"
        y2="4"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
      />
    </svg>
  );
  return (
    <div className="legend">
      <span>
        {line('var(--text)', 3)}
        Found in code
      </span>
      <span>
        {line('var(--warn)', 3, '6 5')}
        Likely, needs a check
      </span>
      <span>
        {line('var(--ok)', 4)}
        Confirmed
      </span>
      <span className="muted">Hover an item to trace its links. Esc clears.</span>
    </div>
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
    <Frame>
      <div className="state">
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
    </Frame>
  );
}

function describePlace(p: Place): string {
  if (p.route) return 'the route';
  if (p.view !== 'map') return VIEW_NAME[p.view];
  if (p.focus) return title(p.focus);
  return 'all repositories';
}
