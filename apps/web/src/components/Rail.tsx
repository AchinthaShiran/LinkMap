import type { WorkspaceResponse } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { lineColour } from '../format';

export type View = 'map' | 'review';

export function Rail(props: {
  workspace: WorkspaceResponse;
  view: View;
  onView(view: View): void;
}) {
  const { workspace } = props;
  const review = useQuery({ queryKey: ['review'], queryFn: api.review });
  const reviewCount = review.data?.length ?? 0;

  return (
    <nav className="rail" aria-label="Workspace">
      <section>
        <h2>Repositories</h2>
        {workspace.projects.length === 0 ? (
          <p className="muted">None yet.</p>
        ) : (
          <ul className="lines">
            {workspace.projects.map((p) => (
              <li
                key={p.id}
                className="line"
                style={{ '--line': lineColour(p.id, workspace.projects) } as React.CSSProperties}
              >
                <span className="line-swatch" aria-hidden="true" />
                <span>
                  {p.name}
                  <span className="meta">
                    {p.types.filter((t) => t !== 'node').join(', ') || 'no framework detected'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="rail-nav">
        <button
          type="button"
          className="link-button"
          aria-current={props.view === 'map' ? 'page' : undefined}
          onClick={() => props.onView('map')}
        >
          Map
        </button>
        <button
          type="button"
          className="link-button"
          aria-current={props.view === 'review' ? 'page' : undefined}
          onClick={() => props.onView('review')}
        >
          Links to check
          <span className={`count ${reviewCount > 0 ? 'attention' : ''}`}>{reviewCount}</span>
        </button>
      </div>

      <AddProject />
    </nav>
  );
}

function AddProject() {
  const client = useQueryClient();
  const [path, setPath] = useState('');
  const add = useMutation({
    mutationFn: async (p: string) => {
      await api.addProject(p);
      return api.scan();
    },
    onSuccess: () => {
      setPath('');
      return client.invalidateQueries();
    },
  });

  return (
    <form
      className="add-project"
      onSubmit={(e) => {
        e.preventDefault();
        if (path.trim()) add.mutate(path.trim());
      }}
    >
      <label htmlFor="add-path">
        <h2>Add a repository</h2>
      </label>
      <input
        id="add-path"
        placeholder="D:\code\my-service"
        value={path}
        onChange={(e) => setPath(e.target.value)}
        spellCheck={false}
      />
      <button type="submit" className="button quiet" disabled={add.isPending || !path.trim()}>
        {add.isPending ? 'Adding and scanning…' : 'Add and scan'}
      </button>
      {add.isError && <p className="form-error">{add.error.message}</p>}
    </form>
  );
}
