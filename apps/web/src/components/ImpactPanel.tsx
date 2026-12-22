import type { GraphNode, Project } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { CONFIDENCE_HELP, title } from '../format';

export function ImpactPanel(props: {
  nodeId: string;
  projects: readonly Project[];
  onSelect(node: GraphNode): void;
  onClose(): void;
}) {
  const impact = useQuery({
    queryKey: ['impact', props.nodeId],
    queryFn: () => api.impact(props.nodeId),
  });

  if (impact.isPending) return <p className="muted">Working out what depends on this…</p>;
  if (impact.isError) return <p className="notice error">{impact.error.message}</p>;
  const { node, items } = impact.data;

  const groups = props.projects
    .map((p) => ({ project: p, items: items.filter((i) => i.node.projectId === p.id) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <header>
        <span className="kind">Impact of changing</span>
        <h2>{title(node)}</h2>
        <p className="muted">
          {items.length === 0
            ? 'Nothing in the workspace depends on this.'
            : `${items.length} ${items.length === 1 ? 'place depends' : 'places depend'} on this, directly or through other code.`}
        </p>
      </header>
      <div className="actions">
        <button type="button" className="button quiet" onClick={props.onClose}>
          Back to details
        </button>
      </div>
      {groups.map(({ project, items: list }) => (
        <section key={project.id} className="impact-group">
          <h3>{project.name}</h3>
          <ul className="impact-list">
            {list
              .sort((a, b) => a.depth - b.depth)
              .map((item) => (
                <li key={item.node.id}>
                  <span className="hops" title="Steps away from the change">
                    {item.depth === 1 ? 'direct' : `${item.depth} steps`}
                  </span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => props.onSelect(item.node)}
                  >
                    <span className="station-name">{title(item.node)}</span>
                  </button>
                  <span
                    className="confidence"
                    data-level={item.confidence}
                    title={CONFIDENCE_HELP[item.confidence]}
                  >
                    {item.confidence}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
