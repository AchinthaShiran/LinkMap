import type { GraphNode, Project } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { CONFIDENCE_HELP, KIND_LABEL, lineColour, title } from '../format';
import { impactMarkdown } from './ImpactPanel';
import { SearchBox } from './SearchBox';

/**
 * Guided impact check: choose what you plan to change, then see everything that depends on it,
 * grouped by repository, nearest first.
 */
export function TraceView(props: {
  start: GraphNode | null;
  projects: readonly Project[];
  onStart(node: GraphNode | null): void;
  onShowOnMap(node: GraphNode): void;
}) {
  const { start } = props;
  return (
    <div className="page">
      <div className="page-inner">
        <header className="page-head">
          <h1>Trace a change</h1>
          <p>
            Choose the function, component or endpoint you plan to change. LinkMap lists everything
            that calls it, directly or through other code, across every repository in this
            workspace.
          </p>
        </header>

        <ol className="guide">
          <li className="guide-step" data-state={start ? 'done' : 'current'}>
            <span className="n">1</span>
            <h2>What are you changing?</h2>
            <div className="body">
              {start ? (
                <div className="status-line">
                  <span className="code">{title(start)}</span>
                  <span className="muted">{KIND_LABEL[start.kind] ?? start.kind}</span>
                  <button
                    type="button"
                    className="button quiet small"
                    onClick={() => props.onStart(null)}
                  >
                    Choose another
                  </button>
                </div>
              ) : (
                <div className="trace-pick">
                  <SearchBox
                    shortcut={false}
                    label="Find what you are changing"
                    placeholder="Type a name or a path, for example createOrder or /api/orders"
                    onSelect={props.onStart}
                  />
                  <span className="muted">
                    You can also open anything on the map and choose “What depends on this”.
                  </span>
                </div>
              )}
            </div>
          </li>
          <li className="guide-step" data-state={start ? 'current' : 'todo'}>
            <span className="n">2</span>
            <h2>Check what depends on it</h2>
            <div className="body">
              {start ? (
                <Dependents
                  node={start}
                  projects={props.projects}
                  onShowOnMap={props.onShowOnMap}
                />
              ) : (
                <span>The list appears here once you choose.</span>
              )}
            </div>
          </li>
        </ol>
      </div>
    </div>
  );
}

function Dependents(props: {
  node: GraphNode;
  projects: readonly Project[];
  onShowOnMap(node: GraphNode): void;
}) {
  const ws = useWorkspace();
  const [copied, setCopied] = useState(false);
  const impact = useQuery({
    queryKey: ws.key('impact', props.node.id),
    queryFn: () => ws.api.impact(props.node.id),
  });
  if (impact.isPending) return <div className="skeleton" style={{ height: '6rem' }} />;
  if (impact.isError) return <p className="notice error">{impact.error.message}</p>;
  const { items } = impact.data;
  if (items.length === 0) {
    return (
      <p className="notice">
        Nothing in this workspace calls {title(props.node)}. Changing it affects only its own code.
      </p>
    );
  }

  const groups = props.projects
    .map((p) => ({
      project: p,
      items: items.filter((i) => i.node.projectId === p.id).sort((a, b) => a.depth - b.depth),
    }))
    .filter((g) => g.items.length > 0);
  const direct = items.filter((i) => i.depth === 1).length;
  const unsure = items.filter((i) => i.confidence === 'inferred').length;

  return (
    <>
      <div className="trace-summary">
        <div>
          <strong>{items.length}</strong>
          <span className="muted">depend on it</span>
        </div>
        <div>
          <strong>{direct}</strong>
          <span className="muted">call it directly</span>
        </div>
        <div>
          <strong>{groups.length}</strong>
          <span className="muted">{groups.length === 1 ? 'repository' : 'repositories'}</span>
        </div>
        {unsure > 0 && (
          <div>
            <strong style={{ color: 'var(--warn)' }}>{unsure}</strong>
            <span className="muted">through likely links</span>
          </div>
        )}
      </div>
      <div className="actions">
        <button
          type="button"
          className="button quiet small"
          onClick={() =>
            void navigator.clipboard
              .writeText(impactMarkdown(title(props.node), groups))
              .then(() => setCopied(true))
          }
        >
          {copied ? 'Copied' : 'Copy as a checklist for a pull request'}
        </button>
      </div>
      {groups.map(({ project, items: list }) => (
        <section
          key={project.id}
          className="trace-group"
          style={{ '--line': lineColour(project.id, props.projects) } as React.CSSProperties}
        >
          <h2>
            <i aria-hidden="true" />
            {project.name} <span className="count">{list.length}</span>
          </h2>
          <ul className="trace-rows">
            {list.map((item) => (
              <li key={item.node.id}>
                <span>
                  <span className="code">{title(item.node)}</span>
                  {item.node.location && (
                    <span className="where">
                      <br />
                      {item.node.location.path}:{item.node.location.startLine}
                      {item.depth > 1 ? `, ${item.depth} steps away` : ', calls it directly'}
                    </span>
                  )}
                </span>
                <span
                  className="confidence"
                  data-level={item.confidence}
                  title={CONFIDENCE_HELP[item.confidence]}
                >
                  {item.confidence === 'inferred' ? 'likely' : item.confidence}
                </span>
                <button
                  type="button"
                  className="button quiet small"
                  onClick={() => props.onShowOnMap(item.node)}
                >
                  Show on map
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
