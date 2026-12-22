import type { GraphView } from '@linkmap/api-contract';
import type { MapDirection } from './MapCanvas';

export interface MapFilter {
  /** Kinds to show around a focused item; null shows all. */
  kinds: ReadonlySet<string> | null;
  /** Only links that are likely or unmatched, and the items they join. */
  uncertainOnly: boolean;
}

const KINDS: { kind: string; label: string }[] = [
  { kind: 'component', label: 'Components' },
  { kind: 'function', label: 'Functions' },
  { kind: 'endpoint', label: 'Endpoints' },
  { kind: 'external_service', label: 'Outside services' },
];

/** Applies the toolbar filter. Repositories and the focused item always stay. */
export function applyFilter(view: GraphView, filter: MapFilter): GraphView {
  const keepAlways = (id: string, kind: string) => kind === 'project' || id === view.focus;
  let nodes = view.nodes.filter(
    (n) => keepAlways(n.id, n.kind) || !filter.kinds || filter.kinds.has(n.kind),
  );
  const ids = new Set(nodes.map((n) => n.id));
  let edges = view.edges.filter((e) => ids.has(e.src) && ids.has(e.dst));
  if (filter.uncertainOnly) {
    edges = edges.filter((e) => e.confidence === 'inferred' || e.confidence === 'unresolved');
    const touched = new Set(edges.flatMap((e) => [e.src, e.dst]));
    nodes = nodes.filter((n) => keepAlways(n.id, n.kind) || touched.has(n.id));
  }
  return { ...view, nodes, edges };
}

export function MapToolbar(props: {
  caption: string;
  hint: React.ReactNode;
  focused: boolean;
  routed: boolean;
  depth: number;
  onDepth(depth: number): void;
  direction: MapDirection;
  onDirection(direction: MapDirection): void;
  filter: MapFilter;
  onFilter(filter: MapFilter): void;
  onShowAll(): void;
}) {
  const { filter } = props;
  const toggleKind = (kind: string) => {
    const current = new Set(filter.kinds ?? KINDS.map((k) => k.kind));
    if (current.has(kind)) current.delete(kind);
    else current.add(kind);
    props.onFilter({
      ...filter,
      kinds: current.size === KINDS.length ? null : current,
    });
  };
  return (
    <div className="map-toolbar">
      <div className="map-caption">
        <h1>{props.caption}</h1>
        {props.hint}
        {(props.focused || props.routed) && (
          <button type="button" className="button quiet small" onClick={props.onShowAll}>
            Show all repositories
          </button>
        )}
      </div>

      <div className="map-controls" role="toolbar" aria-label="Map options">
        <fieldset className="segmented">
          <legend className="visually-hidden">Links</legend>
          <label>
            <input
              type="radio"
              name="map-links"
              checked={!filter.uncertainOnly}
              onChange={() => props.onFilter({ ...filter, uncertainOnly: false })}
            />
            All links
          </label>
          <label>
            <input
              type="radio"
              name="map-links"
              checked={filter.uncertainOnly}
              onChange={() => props.onFilter({ ...filter, uncertainOnly: true })}
            />
            Needs a check
          </label>
        </fieldset>

        {props.focused && !props.routed && (
          <>
            <fieldset className="chips">
              <legend className="visually-hidden">Show</legend>
              {KINDS.map((k) => (
                <label key={k.kind}>
                  <input
                    type="checkbox"
                    checked={!filter.kinds || filter.kinds.has(k.kind)}
                    onChange={() => toggleKind(k.kind)}
                  />
                  {k.label}
                </label>
              ))}
            </fieldset>
            <label className="compact-field">
              Steps
              <select value={props.depth} onChange={(e) => props.onDepth(Number(e.target.value))}>
                {[1, 2, 3, 4].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <label className="compact-field">
          Layout
          <select
            value={props.direction}
            onChange={(e) => props.onDirection(e.target.value as MapDirection)}
          >
            <option value="RIGHT">Left to right</option>
            <option value="DOWN">Top to bottom</option>
            <option value="GRAPH">Graph (drag, double-click to expand)</option>
          </select>
        </label>
      </div>
    </div>
  );
}
