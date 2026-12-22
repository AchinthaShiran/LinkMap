import type { GraphNode, Project } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { CONFIDENCE_HELP, title } from '../format';
import { Loading } from './Loading';

export function ImpactPanel(props: {
  nodeId: string;
  projects: readonly Project[];
  onSelect(node: GraphNode): void;
  onClose(): void;
}) {
  const ws = useWorkspace();
  const [copied, setCopied] = useState(false);
  const impact = useQuery({
    queryKey: ws.key('impact', props.nodeId),
    queryFn: () => ws.api.impact(props.nodeId),
  });

  if (impact.isPending) return <Loading label="Working out what depends on this" />;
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
        {items.length > 0 && (
          <button
            type="button"
            className="button quiet"
            onClick={() =>
              void navigator.clipboard
                .writeText(impactMarkdown(title(node), groups))
                .then(() => setCopied(true))
            }
          >
            {copied ? 'Copied' : 'Copy as Markdown'}
          </button>
        )}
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

/** A checklist for a pull request description, grouped by repository. */
export function impactMarkdown(
  changed: string,
  groups: { project: Project; items: { node: GraphNode; depth: number; confidence: string }[] }[],
): string {
  const lines = [`### What depends on \`${changed}\``, ''];
  for (const { project, items } of groups) {
    lines.push(`**${project.name}** (${items.length})`, '');
    for (const item of [...items].sort((a, b) => a.depth - b.depth)) {
      const where = item.node.location
        ? ` — \`${item.node.location.path}:${item.node.location.startLine}\``
        : '';
      const how = item.depth === 1 ? 'direct' : `${item.depth} steps away`;
      lines.push(`- [ ] ${title(item.node)}${where} (${how}, ${item.confidence})`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
