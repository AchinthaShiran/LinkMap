import { SUPPORTED_FRAMEWORKS, type WorkspaceResponse } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { lineColour } from '../format';
import { FolderPicker } from './FolderPicker';

export type View = 'map' | 'review' | 'ask';

export function Rail(props: {
  workspace: WorkspaceResponse;
  view: View;
  onView(view: View): void;
  selectedProjectId: string | null;
  onSelectProject(projectId: string): void;
  onAdded(): void;
}) {
  const ws = useWorkspace();
  const { workspace } = props;
  const review = useQuery({ queryKey: ws.key('review'), queryFn: ws.api.review });
  const reviewCount = review.data?.length ?? 0;
  const [adding, setAdding] = useState(false);

  return (
    <nav className="rail" aria-label="Workspace">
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
        <button
          type="button"
          className="link-button"
          aria-current={props.view === 'ask' ? 'page' : undefined}
          onClick={() => props.onView('ask')}
        >
          Ask
        </button>
      </div>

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
                <button
                  type="button"
                  className="line-button"
                  aria-current={props.selectedProjectId === p.id ? 'true' : undefined}
                  onClick={() => props.onSelectProject(p.id)}
                >
                  <span className="line-swatch" aria-hidden="true" />
                  <span>
                    {p.name}
                    <span className="meta">{describeTypes(p.types)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="button quiet add-repo" onClick={() => setAdding(true)}>
          Add a repository
        </button>
      </section>

      {adding && (
        <FolderPicker
          workspaceName={workspace.name}
          existing={workspace.projects.map((p) => p.rootPath)}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            props.onAdded();
          }}
        />
      )}
    </nav>
  );
}

/** "React frontend", "FastAPI backend", or a plain note when nothing was recognised. */
export function describeTypes(types: readonly string[]): string {
  // An Android app is described once, however it makes its calls.
  const android = types.includes('android-app');
  const known = SUPPORTED_FRAMEWORKS.filter(
    (f) =>
      types.includes(f.type) && !(f.type === 'jvm' || (android && f.type === 'retrofit-client')),
  ).map((f) => `${f.label.replace(/ \(.*\)$/, '')} ${f.role}`);
  if (android) known.unshift('Android app');
  // Gradle files next to a web app (e.g. a Capacitor shell) do not make it a JVM client.
  else if (types.includes('jvm') && known.length === 0) known.push('Kotlin or Java client');
  if (known.length > 0) return known.join(', ');
  if (types.includes('python')) return 'Python, no web framework found';
  if (types.includes('node')) return 'Node.js, no web framework found';
  return 'No supported framework found';
}
