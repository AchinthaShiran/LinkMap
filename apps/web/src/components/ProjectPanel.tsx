import type { GraphNode, Project } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../api';
import { KIND_LABEL, lineColour, title } from '../format';

export function ProjectPanel(props: {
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
