import type { GraphNode, GraphView, Project, TraceResponse } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { useMemo, useState } from 'react';
import { ApiFailure, api } from './api';
import { ImpactPanel } from './components/ImpactPanel';
import { MapCanvas } from './components/MapCanvas';
import { Rail, type View } from './components/Rail';
import { ReviewPanel } from './components/ReviewPanel';
import { SearchBox } from './components/SearchBox';
import { StationPanel } from './components/StationPanel';
import { KIND_LABEL, lineColour, title } from './format';

type Panel =
  | { type: 'detail'; nodeId: string }
  | { type: 'impact'; nodeId: string }
  | { type: 'project'; projectId: string }
  | null;

interface Route {
  from: GraphNode;
  to: GraphNode;
  result: TraceResponse;
}

export function App() {
  const client = useQueryClient();
  const [view, setView] = useState<View>('map');
  const [focus, setFocus] = useState<GraphNode | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [traceFrom, setTraceFrom] = useState<GraphNode | null>(null);
  const [route, setRoute] = useState<Route | null>(null);

  const workspace = useQuery({ queryKey: ['workspace'], queryFn: api.workspace });
  const graph = useQuery({
    queryKey: ['graph', focus?.id ?? 'system'],
    queryFn: () => api.graph(focus?.id),
    enabled: workspace.isSuccess,
  });
  const scan = useMutation({ mutationFn: api.scan, onSuccess: () => client.invalidateQueries() });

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
    const result = await api.trace(traceFrom.id, to.id);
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
  if (!workspace.data) return <p className="map-empty">Loading the workspace…</p>;
  const ws = workspace.data;
  const projects = ws.projects;

  const caption = route
    ? route.result.steps
      ? `Route from ${title(route.from)} to ${title(route.to)}`
      : `No route from ${title(route.from)} to ${title(route.to)}`
    : focus
      ? `Around ${title(focus)}`
      : 'All repositories';

  return (
    <div className="shell">
      <header className="topbar">
        <span className="wordmark">
          <Wordmark />
          LinkMap
        </span>
        <span className="workspace-name">{ws.name}</span>
        <SearchBox onSelect={select} />
        <span className="spacer" />
        <span className="muted" aria-live="polite">
          {scan.isPending
            ? 'Scanning…'
            : scan.data
              ? `Scanned: ${scan.data.indexed} changed file${scan.data.indexed === 1 ? '' : 's'}`
              : `${ws.stats.nodes} items, ${ws.stats.edges} links`}
        </span>
        <button
          type="button"
          className="button"
          disabled={scan.isPending}
          onClick={() => scan.mutate()}
        >
          Scan again
        </button>
      </header>

      <Rail workspace={ws} view={view} onView={setView} />

      <main className="map" aria-label="Map">
        {projects.length === 0 ? (
          <div className="map-empty">
            <h1>Add a repository to draw the map</h1>
            <p>
              Enter a folder path on the left. LinkMap reads the code on this machine, finds
              components, functions and endpoints, and connects them across repositories.
            </p>
          </div>
        ) : (
          <>
            <div className="map-caption">
              <h1>{caption}</h1>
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
                />
              </ReactFlowProvider>
            )}
            <Legend />
          </>
        )}
      </main>

      {(view === 'review' || panel) && (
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
          ) : panel?.type === 'project' ? (
            <ProjectPanel projectId={panel.projectId} projects={projects} onSelect={select} />
          ) : null}
        </aside>
      )}
    </div>
  );
}

function ProjectPanel(props: {
  projectId: string;
  projects: readonly Project[];
  onSelect(node: GraphNode): void;
}) {
  const { projects } = props;
  const nodes = useQuery({
    queryKey: ['project-nodes', props.projectId],
    queryFn: () => api.projectNodes(props.projectId),
  });
  const project = projects.find((p) => p.id === props.projectId);
  const groups = ['component', 'endpoint', 'function', 'class'].map((kind) => ({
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
    <div className="legend" aria-label="Legend">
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
  const noKey = error instanceof ApiFailure && error.status === 401;
  return (
    <div className="map-empty">
      <h1>{noKey ? 'Open LinkMap from your terminal' : 'LinkMap is not responding'}</h1>
      <p>
        {noKey
          ? 'This page needs the link printed by `linkmap serve`. It carries a key that keeps other sites and programs out of your workspace.'
          : `Check that \`linkmap serve\` is still running, then reload. (${error.message})`}
      </p>
    </div>
  );
}
