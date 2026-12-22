import type { GraphNode, Project, RelatedNode } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../api';
import { CONFIDENCE_HELP, EDGE_LABEL, KIND_LABEL, lineColour, title, where } from '../format';
import { Loading } from './Loading';

interface StationPanelProps {
  nodeId: string;
  projects: readonly Project[];
  traceFrom: GraphNode | null;
  onSelect(node: GraphNode): void;
  onShowImpact(node: GraphNode): void;
  onStartTrace(node: GraphNode): void;
  onTraceTo(node: GraphNode): void;
}

export function StationPanel(props: StationPanelProps) {
  const { nodeId, projects, traceFrom } = props;
  const ws = useWorkspace();
  const detail = useQuery({ queryKey: ws.key('node', nodeId), queryFn: () => ws.api.node(nodeId) });

  if (detail.isPending) return <Loading label="Loading details" />;
  if (detail.isError) return <p className="notice error">{detail.error.message}</p>;
  const { node, project, dependsOn, usedBy } = detail.data;

  return (
    <>
      <header>
        <span className="kind">
          {KIND_LABEL[node.kind] ?? node.kind} in {project?.name ?? 'unknown repository'}
        </span>
        <h2>{title(node)}</h2>
        <span className="path">{where(node)}</span>
      </header>

      {typeof node.props.doc === 'string' && <p className="node-doc">{node.props.doc}</p>}

      <div className="actions">
        <button type="button" className="button quiet" onClick={() => props.onShowImpact(node)}>
          What depends on this
        </button>
        {traceFrom && traceFrom.id !== node.id ? (
          <button type="button" className="button" onClick={() => props.onTraceTo(node)}>
            Trace from {title(traceFrom)} to here
          </button>
        ) : (
          <button type="button" className="button quiet" onClick={() => props.onStartTrace(node)}>
            Trace a route from here
          </button>
        )}
      </div>

      <Connections
        heading="Depends on"
        items={dependsOn}
        direction="out"
        projects={projects}
        onSelect={props.onSelect}
        empty="Nothing found that this depends on."
      />
      <Connections
        heading="Used by"
        items={usedBy}
        direction="in"
        projects={projects}
        onSelect={props.onSelect}
        empty="Nothing in the workspace uses this."
      />
    </>
  );
}

function Connections(props: {
  heading: string;
  items: RelatedNode[];
  direction: 'out' | 'in';
  projects: readonly Project[];
  empty: string;
  onSelect(node: GraphNode): void;
}) {
  return (
    <section>
      <h3>{props.heading}</h3>
      {props.items.length === 0 ? (
        <p className="muted">{props.empty}</p>
      ) : (
        <ul className="connections">
          {props.items.map(({ edge, node, evidence }) => (
            <li
              key={edge.id}
              className="connection"
              style={
                { '--line': lineColour(node.projectId, props.projects) } as React.CSSProperties
              }
            >
              <span className={`track ${edge.confidence}`} aria-hidden="true" />
              <div>
                <button type="button" className="link-button" onClick={() => props.onSelect(node)}>
                  <span className="station-name">{title(node)}</span>
                </button>
                <span className="relation">
                  {EDGE_LABEL[edge.kind]?.[props.direction === 'out' ? 0 : 1] ?? edge.kind},{' '}
                  <span
                    className="confidence"
                    data-level={edge.confidence}
                    title={CONFIDENCE_HELP[edge.confidence]}
                  >
                    {CONFIDENCE_HELP[edge.confidence].toLowerCase()}
                  </span>
                </span>
                {evidence.slice(0, 2).map((ev) => (
                  <div key={ev.id} className="evidence">
                    {ev.location && (
                      <span className="code">{`${ev.location.path}:${ev.location.startLine}`}</span>
                    )}
                    {ev.snippet && ev.snippet !== node.name && <code>{ev.snippet}</code>}
                    {edge.kind === 'http_calls' && <span>{ev.rationale}</span>}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
