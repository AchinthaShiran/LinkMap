import type {
  ExternalService,
  ExternalUse,
  GraphNode,
  Project,
  ServiceCategory,
  ServiceSuggestion,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../api';
import { title } from '../format';
import { RepoTag } from './RepoTag';

/** Section headings, in page order. Unknown APIs come first: they ask for a decision. */
const SECTIONS: [ServiceCategory, string][] = [
  ['unknown-api', 'APIs not in this workspace'],
  ['database', 'Databases'],
  ['cache', 'Caches'],
  ['queue', 'Queues and streams'],
  ['search', 'Search'],
  ['storage', 'File storage'],
  ['ai', 'AI'],
  ['payments', 'Payments'],
  ['messaging', 'Email and messaging'],
  ['cloud', 'Cloud platforms'],
  ['api', 'Other web APIs'],
];

/** Outside services the code calls: data stores, AI APIs, payments, cloud, and other APIs. */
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
            What your code connects to outside this workspace: databases, queues, services such as
            Stripe or Vertex AI, and APIs whose code isn't here. LinkMap finds them from calls,
            library imports, and connection settings in config files.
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
          SECTIONS.map(([category, heading]) => {
            const items = list.filter((s) => (s.category ?? 'api') === category);
            if (items.length === 0) return null;
            return (
              <section key={category} className="service-group" aria-label={heading}>
                <h2 className="service-group-head">
                  {heading} <span className="muted">{items.length}</span>
                </h2>
                {category === 'unknown-api' && (
                  <p className="muted service-group-note">
                    Calls to routes that no repository in this workspace serves. Add the repository
                    that serves them and LinkMap links the calls to its endpoints.
                  </p>
                )}
                <div className="service-list">
                  {items.map((s) => (
                    <ServiceCard key={s.id} service={s} {...props} />
                  ))}
                </div>
              </section>
            );
          })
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
          <h3 id={`svc-${service.id}`}>{service.name}</h3>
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
      {service.category === 'unknown-api' && <Suggestions service={service} />}
      <ul className="service-uses">
        {service.uses.map((u) => (
          <Use key={`${u.projectId}:${u.path}:${u.line}:${u.detail}`} use={u} {...props} />
        ))}
      </ul>
    </section>
  );
}

const HOW: Record<ExternalUse['how'], string> = {
  http: 'Calls',
  sdk: 'Imports',
  config: 'Configured',
};

/** Folders on this computer that may hold the API's code, each with a button to add it. */
function Suggestions(props: { service: ExternalService }) {
  const suggestions = props.service.suggestions ?? [];
  if (suggestions.length === 0) {
    return (
      <p className="service-suggest-none muted">
        No folder next to your repositories looks like it serves these routes. If you have the code,
        add it from the workspace page.
      </p>
    );
  }
  return (
    <div className="service-suggest">
      <p className="service-suggest-lead">Possibly served by</p>
      <ul>
        {suggestions.map((s) => (
          <Suggestion key={s.path} suggestion={s} />
        ))}
      </ul>
    </div>
  );
}

function Suggestion(props: { suggestion: ServiceSuggestion }) {
  const { suggestion } = props;
  const ws = useWorkspace();
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: () => ws.api.addProject(suggestion.path),
    onSuccess: () => client.invalidateQueries({ queryKey: ws.key() }),
  });
  return (
    <li>
      <div>
        <strong>{suggestion.name}</strong> <span className="code muted">{suggestion.path}</span>
        <div className="muted">{suggestion.reasons.join('; ')}</div>
        {add.isError && <div className="notice error">{add.error.message}</div>}
      </div>
      <button
        type="button"
        className="button small"
        disabled={add.isPending || add.isSuccess}
        onClick={() => add.mutate()}
      >
        {add.isSuccess ? 'Added' : add.isPending ? 'Adding…' : 'Add to workspace'}
      </button>
    </li>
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
      <span className="how">{HOW[use.how]}</span>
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
