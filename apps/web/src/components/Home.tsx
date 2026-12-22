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
    <div className="page home">
      <div className="page-inner">
        <header className="page-head">
          <h1>{first ? 'Map how your code connects' : 'Workspaces'}</h1>
          <p>
            {first
              ? 'A workspace holds the repositories of one system, such as a web app and its API. LinkMap reads them on this computer and shows which calls reach which endpoints.'
              : 'Each workspace is a separate system. Links never cross from one workspace to another.'}
          </p>
        </header>

        {first && (
          <ol className="steps" aria-label="Setup steps">
            {['Name the workspace', 'Add repositories', 'Scan', 'Review the map'].map(
              (label, i) => (
                <li key={label} className="step-chip" data-state={i === 0 ? 'current' : 'todo'}>
                  <span className="n">{i + 1}</span>
                  {label}
                </li>
              ),
            )}
          </ol>
        )}

        {workspaces.isError && <p className="notice error">{workspaces.error.message}</p>}
        {workspaces.isPending && (
          <div className="workspace-list">
            <div className="skeleton" style={{ height: '7rem' }} />
            <div className="skeleton" style={{ height: '7rem' }} />
          </div>
        )}

        {list.length > 0 && (
          <ul className="workspace-list">
            {list.map((ws) => (
              <li key={ws.id} className={ws.missing ? 'workspace-card missing' : 'workspace-card'}>
                <a
                  href={`/w/${encodeURIComponent(ws.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    if (!ws.missing) navigate({ page: 'workspace', id: ws.id });
                  }}
                  aria-disabled={ws.missing || undefined}
                >
                  <h2>{ws.name}</h2>
                </a>
                <RepoDots workspace={ws} />
                <Stats workspace={ws} />
                <RemoveButton
                  workspace={ws}
                  busy={remove.isPending}
                  onRemove={() => remove.mutate(ws.id)}
                />
              </li>
            ))}
          </ul>
        )}

        <form
          className="box new-network"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate(name.trim());
          }}
        >
          <label htmlFor="new-workspace">
            <strong>{first ? 'Name your first workspace' : 'New workspace'}</strong>
          </label>
          <div className="inline-form">
            <input
              id="new-workspace"
              value={name}
              placeholder="For example: Shop, or SkillUp"
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              // biome-ignore lint/a11y/noAutofocus: the only task on a first visit
              autoFocus={first}
            />
            <button type="submit" className="button" disabled={!name.trim() || create.isPending}>
              {first ? 'Create and add repositories' : 'Create workspace'}
            </button>
          </div>
          {create.isError && <p className="form-error">{create.error.message}</p>}
          <p className="muted">
            Workspaces made with <code>linkmap init</code> in a terminal appear here too.
          </p>
        </form>
      </div>
    </div>
  );
}

function Stats({ workspace: ws }: { workspace: WorkspaceSummary }) {
  if (ws.missing) return <p className="muted">Folder not found: {ws.path}</p>;
  if (ws.projects.length === 0)
    return <p className="muted">No repositories yet. Open it to add some.</p>;
  return (
    <div className="stat-row">
      <span>
        <strong>{ws.stats?.crossProject ?? 0}</strong> links
      </span>
      <span className={ws.toCheck > 0 ? 'warn' : undefined}>
        <strong>{ws.toCheck}</strong> to check
      </span>
      <span>
        {ws.stats?.lastIndexedAt ? `Scanned ${timeAgo(ws.stats.lastIndexedAt)}` : 'Not scanned yet'}
      </span>
    </div>
  );
}

function RepoDots({ workspace }: { workspace: WorkspaceSummary }) {
  if (workspace.projects.length === 0) return null;
  return (
    <div className="repo-dots">
      {workspace.projects.slice(0, 8).map((p, i) => (
        <span
          key={p.id}
          style={{ '--line': LINE_COLOURS[i % LINE_COLOURS.length] } as React.CSSProperties}
        >
          <i aria-hidden="true" />
          {p.name}
        </span>
      ))}
      {workspace.projects.length > 8 && (
        <span className="muted">and {workspace.projects.length - 8} more</span>
      )}
    </div>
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
