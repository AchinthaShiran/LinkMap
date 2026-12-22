import type { WorkspaceSummary } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { LINE_COLOURS, timeAgo } from '../format';
import { navigate } from '../router';
import { Icon } from './Icon';
import { describeTypes } from './Rail';
import { RepoAvatar } from './RepoAvatar';

function openWorkspace(id: string, view?: 'review') {
  if (view) window.history.pushState(null, '', `/w/${encodeURIComponent(id)}?view=${view}`);
  navigate({ page: 'workspace', id });
}

/** The list of workspaces, and the place to start a new one. */
export function Home() {
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const list = workspaces.data ?? [];
  const first = workspaces.isSuccess && list.length === 0;
  const [creating, setCreating] = useState(false);

  return (
    <div className="page home">
      <div className="page-inner">
        <header className="home-head">
          <div>
            <h1>{first ? 'Map how your code connects' : 'Workspaces'}</h1>
            <p>
              {first
                ? 'A workspace holds the repositories of one system, such as a web app and its API. LinkMap reads them on this computer and shows which calls reach which endpoints.'
                : 'Each workspace is one system: its repositories and the links between them.'}
            </p>
          </div>
          {!first && !creating && (
            <button type="button" className="button" onClick={() => setCreating(true)}>
              <Icon name="plus" size={14} />
              New workspace
            </button>
          )}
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

        {(first || creating) && (
          <NewWorkspace first={first} onCancel={first ? undefined : () => setCreating(false)} />
        )}

        {workspaces.isError && <p className="notice error">{workspaces.error.message}</p>}
        {workspaces.isPending && (
          <div className="workspace-list">
            <div className="skeleton" style={{ height: '11rem' }} />
            <div className="skeleton" style={{ height: '11rem' }} />
          </div>
        )}

        {list.length > 0 && (
          <ul className="workspace-list">
            {list.map((ws) => (
              <WorkspaceCard key={ws.id} workspace={ws} />
            ))}
          </ul>
        )}

        {list.length > 0 && (
          <p className="muted home-foot">
            Workspaces made with <code>linkmap init</code> in a terminal appear here too.
          </p>
        )}
      </div>
    </div>
  );
}

function NewWorkspace(props: { first: boolean; onCancel?: () => void }) {
  const client = useQueryClient();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: (n: string) => api.createWorkspace(n),
    onSuccess: async (ws) => {
      await client.invalidateQueries({ queryKey: ['workspaces'] });
      navigate({ page: 'workspace', id: ws.id });
    },
  });
  return (
    <form
      className="new-workspace"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) create.mutate(name.trim());
      }}
    >
      <label htmlFor="new-workspace">
        {props.first ? 'Name your first workspace' : 'Name the new workspace'}
      </label>
      <div className="inline-form">
        <input
          id="new-workspace"
          value={name}
          placeholder="For example: Shop, or SkillUp"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') props.onCancel?.();
          }}
          maxLength={80}
          // biome-ignore lint/a11y/noAutofocus: the form opens because the person asked for it
          autoFocus
        />
        <button type="submit" className="button" disabled={!name.trim() || create.isPending}>
          {props.first ? 'Create and add repositories' : 'Create'}
        </button>
        {props.onCancel && (
          <button type="button" className="button quiet" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
      {create.isError && <p className="form-error">{create.error.message}</p>}
    </form>
  );
}

function WorkspaceCard({ workspace: ws }: { workspace: WorkspaceSummary }) {
  const scanned = ws.stats?.lastIndexedAt;
  const empty = ws.projects.length === 0;
  return (
    <li className={ws.missing ? 'workspace-card missing' : 'workspace-card'}>
      <div className="card-top">
        <a
          className="card-title"
          href={`/w/${encodeURIComponent(ws.id)}`}
          onClick={(e) => {
            e.preventDefault();
            if (!ws.missing) openWorkspace(ws.id);
          }}
          aria-disabled={ws.missing || undefined}
        >
          <h2>{ws.name}</h2>
        </a>
        <span className="muted card-when">
          {ws.missing
            ? 'Folder missing'
            : scanned
              ? `Scanned ${timeAgo(scanned)}`
              : empty
                ? 'Empty'
                : 'Not scanned yet'}
        </span>
      </div>

      {ws.missing ? (
        <p className="muted">LinkMap can't find {ws.path}. Remove it, or put the folder back.</p>
      ) : empty ? (
        <p className="muted">No repositories yet. Open it to add the first one.</p>
      ) : (
        <>
          <ul className="card-repos" aria-label="Repositories">
            {ws.projects.slice(0, 4).map((p, i) => (
              <li key={p.id}>
                <RepoAvatar
                  name={p.name}
                  colour={LINE_COLOURS[i % LINE_COLOURS.length] as string}
                  size="small"
                />
                <span className="repo-name">{p.name}</span>
                <span className="muted">{describeTypes(p.types)}</span>
              </li>
            ))}
            {ws.projects.length > 4 && (
              <li className="muted more">and {ws.projects.length - 4} more</li>
            )}
          </ul>
          <dl className="card-stats">
            <div>
              <dt>Repositories</dt>
              <dd>{ws.projects.length}</dd>
            </div>
            <div>
              <dt>Links</dt>
              <dd>{ws.stats?.crossProject ?? 0}</dd>
            </div>
            <div className={ws.toCheck > 0 ? 'warn' : undefined}>
              <dt>To check</dt>
              <dd>{ws.toCheck}</dd>
            </div>
          </dl>
        </>
      )}

      <div className="card-actions">
        {!ws.missing && (
          <button type="button" className="button small" onClick={() => openWorkspace(ws.id)}>
            {empty ? 'Add repositories' : 'Open map'}
          </button>
        )}
        {!ws.missing && ws.toCheck > 0 && (
          <button
            type="button"
            className="button quiet small"
            onClick={() => openWorkspace(ws.id, 'review')}
          >
            Review {ws.toCheck} {ws.toCheck === 1 ? 'link' : 'links'}
          </button>
        )}
        <RemoveButton workspace={ws} />
      </div>
    </li>
  );
}

function RemoveButton({ workspace }: { workspace: WorkspaceSummary }) {
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.removeWorkspace(workspace.id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['workspaces'] }),
  });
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
      <div className="inline-form">
        <button
          type="button"
          className="button danger small"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          Remove {workspace.name}
        </button>
        <button type="button" className="button quiet small" onClick={() => setConfirming(false)}>
          Keep it
        </button>
      </div>
    </div>
  );
}
