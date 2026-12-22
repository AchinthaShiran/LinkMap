import type { WorkspaceSummary } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { LINE_COLOURS, timeAgo } from '../format';
import { navigate } from '../router';

/** The list of workspaces: each one drawn as its own transit line. */
export function Home() {
  const client = useQueryClient();
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: (n: string) => api.createWorkspace(n),
    onSuccess: async (ws) => {
      await client.invalidateQueries({ queryKey: ['workspaces'] });
      navigate({ page: 'workspace', id: ws.id });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.removeWorkspace(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['workspaces'] }),
  });

  const list = workspaces.data ?? [];
  const first = workspaces.isSuccess && list.length === 0;

  return (
    <main className="home">
      <header className="home-head">
        <h1>{first ? 'Map how your code connects' : 'Your workspaces'}</h1>
        <p className="muted">
          {first
            ? 'A workspace holds the repositories of one system, such as a web app and its API. LinkMap only links repositories inside the same workspace.'
            : 'Each workspace is a separate system. Links never cross from one to another.'}
        </p>
      </header>

      {workspaces.isError && <p className="notice error">{workspaces.error.message}</p>}

      {list.length > 0 && (
        <ol className="networks">
          {list.map((ws) => (
            <li key={ws.id} className={ws.missing ? 'network missing' : 'network'}>
              <a
                className="network-link"
                href={`/w/${encodeURIComponent(ws.id)}`}
                onClick={(e) => {
                  e.preventDefault();
                  if (!ws.missing) navigate({ page: 'workspace', id: ws.id });
                }}
                aria-disabled={ws.missing || undefined}
              >
                <h2>{ws.name}</h2>
                <LineStrip workspace={ws} />
                <p className="network-status">{statusLine(ws)}</p>
              </a>
              <RemoveButton
                workspace={ws}
                busy={remove.isPending}
                onRemove={() => remove.mutate(ws.id)}
              />
            </li>
          ))}
        </ol>
      )}

      <form
        className="new-network"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate(name.trim());
        }}
      >
        <label htmlFor="new-workspace">
          {first ? 'Name your first workspace' : 'New workspace'}
        </label>
        <div className="new-network-row">
          <input
            id="new-workspace"
            value={name}
            placeholder="For example: Shop, or SkillUp"
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
          <button type="submit" className="button" disabled={!name.trim() || create.isPending}>
            Create workspace
          </button>
        </div>
        {create.isError && <p className="form-error">{create.error.message}</p>}
        <p className="muted">
          You'll add repositories next. Workspaces made with <code>linkmap init</code> appear here
          too.
        </p>
      </form>
    </main>
  );
}

function statusLine(ws: WorkspaceSummary): string {
  if (ws.missing) return `Folder not found: ${ws.path}`;
  const repos = ws.projects.length;
  if (repos === 0) return 'No repositories yet.';
  const links = ws.stats ? ws.stats.crossProject : 0;
  const parts = [
    `${repos} ${repos === 1 ? 'repository' : 'repositories'}`,
    `${links} ${links === 1 ? 'link' : 'links'} between them`,
    ws.toCheck > 0 ? `${ws.toCheck} to check` : 'nothing to check',
  ];
  const scanned = ws.stats?.lastIndexedAt
    ? `Scanned ${timeAgo(ws.stats.lastIndexedAt)}.`
    : 'Not scanned yet.';
  return `${parts.join(', ')}. ${scanned}`;
}

/** The workspace's repositories as stations on one line, in their map colours. */
function LineStrip({ workspace }: { workspace: WorkspaceSummary }) {
  const stations = workspace.projects.slice(0, 8);
  const gap = 132;
  const width = Math.max(1, stations.length) * gap;
  if (stations.length === 0) {
    return (
      <svg className="line-strip" width={gap} height="40" aria-hidden="true">
        <line x1="10" y1="14" x2={gap - 10} y2="14" className="strip-empty" />
      </svg>
    );
  }
  return (
    <svg
      className="line-strip"
      viewBox={`0 0 ${width} 40`}
      width={width}
      height="40"
      role="img"
      aria-label={`Repositories: ${stations.map((s) => s.name).join(', ')}`}
    >
      {stations.map((p, i) => {
        const x = i * gap + 12;
        const colour = LINE_COLOURS[i % LINE_COLOURS.length];
        return (
          <g key={p.id}>
            {i < stations.length - 1 && (
              <line x1={x} y1="12" x2={x + gap} y2="12" stroke={colour} strokeWidth="6" />
            )}
            <circle cx={x} cy="12" r="7" fill="#fff" stroke={colour} strokeWidth="4" />
            <text x={x - 8} y="36" className="strip-label">
              {p.name.length > 16 ? `${p.name.slice(0, 15)}…` : p.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function RemoveButton(props: { workspace: WorkspaceSummary; busy: boolean; onRemove(): void }) {
  const [confirming, setConfirming] = useState(false);
  const { workspace } = props;
  if (!confirming) {
    return (
      <button type="button" className="link-button remove" onClick={() => setConfirming(true)}>
        Remove
      </button>
    );
  }
  return (
    <div className="confirm-remove" role="alert">
      <p>
        {workspace.managed
          ? `Remove ${workspace.name} and its map? Your repositories are not touched.`
          : `Remove ${workspace.name} from this list? Its .linkmap folder stays in ${workspace.path}.`}
      </p>
      <button
        type="button"
        className="button danger"
        disabled={props.busy}
        onClick={props.onRemove}
      >
        Remove {workspace.name}
      </button>
      <button type="button" className="button quiet" onClick={() => setConfirming(false)}>
        Keep it
      </button>
    </div>
  );
}
