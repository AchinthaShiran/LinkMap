import type { CrossLink, GraphNode, Project } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../api';
import { CONFIDENCE_HELP, lineColour, plural, shortWhere, title, where } from '../format';
import { Loading } from './Loading';

/** Every link from one repository to another: what the line on the overview stands for. */
export function LinksPanel(props: {
  from: string;
  to: string;
  projects: readonly Project[];
  onSelect(node: GraphNode): void;
}) {
  const ws = useWorkspace();
  const [filter, setFilter] = useState('');
  const links = useQuery({
    queryKey: ws.key('links', props.from, props.to),
    queryFn: () => ws.api.links(props.from, props.to),
  });
  const name = (id: string) => props.projects.find((p) => p.id === id)?.name ?? id;

  const groups = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const byTarget = new Map<string, { target: GraphNode; links: CrossLink[] }>();
    for (const link of links.data ?? []) {
      const haystack = `${title(link.to)} ${title(link.from)} ${where(link.from)}`.toLowerCase();
      if (needle && !haystack.includes(needle)) continue;
      const group = byTarget.get(link.to.id) ?? { target: link.to, links: [] };
      group.links.push(link);
      byTarget.set(link.to.id, group);
    }
    return [...byTarget.values()];
  }, [links.data, filter]);

  const total = links.data?.length ?? 0;
  const shown = groups.reduce((n, g) => n + g.links.length, 0);
  return (
    <>
      <header>
        <span className="kind">Between repositories</span>
        <h2 className="link-pair">
          <span style={{ color: lineColour(props.from, props.projects) }}>{name(props.from)}</span>
          <span aria-label="to"> to </span>
          <span style={{ color: lineColour(props.to, props.projects) }}>{name(props.to)}</span>
        </h2>
        {links.data && (
          <p className="muted">
            {filter.trim()
              ? `${shown} of ${plural(total, 'link')} match the filter.`
              : `${plural(total, 'link')} to ${plural(groups.length, 'endpoint')}.`}
          </p>
        )}
      </header>
      {links.isPending && <Loading label="Loading the calls behind this line" />}
      {links.isError && <p className="notice error">{links.error.message}</p>}
      {total > 6 && (
        <label className="filter">
          <span className="visually-hidden">Filter links</span>
          <input
            type="search"
            value={filter}
            placeholder="Filter by endpoint, function or file"
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      )}
      <ul className="link-groups">
        {groups.map(({ target, links: group }) => (
          <li
            key={target.id}
            style={{ '--line': lineColour(props.to, props.projects) } as React.CSSProperties}
          >
            <button
              type="button"
              className="link-button target"
              onClick={() => props.onSelect(target)}
            >
              {title(target)}
            </button>
            <ul>
              {group.map(({ edge, from }) => (
                <li key={edge.id}>
                  <span className={`track ${edge.confidence}`} aria-hidden="true" />
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => props.onSelect(from)}
                  >
                    {title(from)}
                  </button>
                  <span className="code" title={where(from)}>
                    {shortWhere(from)}
                  </span>
                  {edge.confidence !== 'detected' && (
                    <span className="confidence" data-level={edge.confidence}>
                      {CONFIDENCE_HELP[edge.confidence]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}
