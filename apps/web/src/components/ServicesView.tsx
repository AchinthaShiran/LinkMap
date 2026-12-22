import type { ExternalService, ExternalUse, GraphNode, Project } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../api';
import { title } from '../format';
import { RepoTag } from './RepoTag';

/** Outside services the code calls: AI APIs, payments, cloud, analytics. */
export function ServicesView(props: {
  projects: readonly Project[];
  onOpenNode(node: GraphNode): void;
}) {
  const ws = useWorkspace();
  const services = useQuery({ queryKey: ws.key('external'), queryFn: ws.api.external });
  const list = services.data ?? [];

  return (
    <div className="page services">
      <div className="page-inner">
        <header className="page-head">
          <h1>Outside services</h1>
          <p>
            Services your code calls outside this workspace, such as Google Vertex AI, Stripe or
            Firebase. LinkMap finds them from calls to full URLs and from imports of their
            libraries.
          </p>
        </header>

        {services.isPending ? (
          <div className="skeleton" style={{ height: '6rem' }} />
        ) : services.isError ? (
          <div className="notice error">
            The list didn't load: {services.error.message}{' '}
            <button type="button" className="link-button" onClick={() => void services.refetch()}>
              Try again
            </button>
          </div>
        ) : list.length === 0 ? (
          <p className="muted">
            No outside services found. Calls to full URLs and imports of libraries such as
            @google-cloud/vertexai, openai or stripe show up here after a scan.
          </p>
        ) : (
          <div className="service-list">
            {list.map((s) => (
              <ServiceCard key={s.id} service={s} {...props} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ServiceCard(props: {
  service: ExternalService;
  projects: readonly Project[];
  onOpenNode(node: GraphNode): void;
}) {
  const { service, projects } = props;
  const ws = useWorkspace();
  const client = useQueryClient();
  const toggle = useMutation({
    mutationFn: async (ignored: boolean) => {
      for (const host of service.hosts) await ws.api.setHostIgnored(host, ignored);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ws.key() }),
  });
  const repos = [...new Set(service.uses.map((u) => u.projectId))];

  return (
    <section className="service" aria-labelledby={`svc-${service.id}`}>
      <header className="service-head">
        <div>
          <h2 id={`svc-${service.id}`}>{service.name}</h2>
          <div className="service-meta">
            {repos.map((id) => (
              <RepoTag key={id} id={id} projects={projects} />
            ))}
            {service.hosts.map((h) => (
              <span key={h} className="code">
                {h}
              </span>
            ))}
          </div>
        </div>
        <div className="service-side">
          <span className="muted">
            {service.uses.length} {service.uses.length === 1 ? 'place' : 'places'}
          </span>
          {service.hosts.length > 0 && (
            <button
              type="button"
              className="button quiet small"
              disabled={toggle.isPending}
              onClick={() => toggle.mutate(!service.ignored)}
              title={
                service.ignored
                  ? 'Show calls to this service in the review queue again'
                  : 'Stop asking about calls to this service in the review queue'
              }
            >
              {service.ignored ? 'Review its calls again' : 'Skip in review'}
            </button>
          )}
        </div>
      </header>
      <ul className="service-uses">
        {service.uses.map((u) => (
          <Use key={`${u.projectId}:${u.path}:${u.line}:${u.detail}`} use={u} {...props} />
        ))}
      </ul>
    </section>
  );
}

function Use(props: {
  use: ExternalUse;
  projects: readonly Project[];
  onOpenNode(node: GraphNode): void;
}) {
  const { use } = props;
  return (
    <li>
      <span className="how">{use.how === 'http' ? 'Calls' : 'Imports'}</span>
      <span className="code detail">{use.detail}</span>
      <span className="muted where">
        <RepoTag id={use.projectId} projects={props.projects} />
        {use.from && (
          <button
            type="button"
            className="link-button accent"
            onClick={() => props.onOpenNode(use.from as GraphNode)}
          >
            {title(use.from)}
          </button>
        )}
        <span className="code">{`${use.path}:${use.line}`}</span>
      </span>
    </li>
  );
}
