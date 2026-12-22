import { SUPPORTED_FRAMEWORKS } from '@linkmap/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, useWorkspace } from '../api';
import { Loading, Spinner } from './Loading';
import { describeTypes } from './Rail';

/**
 * Browse this machine's folders (listed by the local daemon) and add one as a repository.
 * Shows what LinkMap will detect before anything is added.
 */
export function FolderPicker(props: {
  workspaceName: string;
  existing: readonly string[];
  onClose(): void;
  onAdded(): void;
}) {
  const ws = useWorkspace();
  const dialog = useRef<HTMLDialogElement>(null);
  const [path, setPath] = useState<string | undefined>(undefined);
  const [chosen, setChosen] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  const listing = useQuery({
    queryKey: ['folders', path ?? ''],
    queryFn: () => api.folders(path),
  });
  // Start in the home folder, which is where most people keep their code.
  useEffect(() => {
    if (path === undefined && listing.data) setPath(listing.data.home);
  }, [path, listing.data]);

  const target = chosen ?? listing.data?.path ?? null;
  const inspection = useQuery({
    queryKey: ['inspect', target],
    queryFn: () => api.inspectFolder(target as string),
    enabled: target !== null,
  });
  const add = useMutation({
    mutationFn: async (folder: string) => {
      await ws.api.addProject(folder);
      return ws.api.scan();
    },
    onSuccess: props.onAdded,
  });

  const already = target !== null && props.existing.some((p) => samePath(p, target));
  const open = (folder: string) => {
    setPath(folder);
    setChosen(null);
  };

  return (
    <dialog
      ref={dialog}
      className="folder-picker"
      aria-labelledby="picker-title"
      onClose={props.onClose}
      onCancel={props.onClose}
    >
      <header>
        <h2 id="picker-title">Add a repository to {props.workspaceName}</h2>
        <p className="muted">
          Pick the folder that holds the code, usually the one with .git in it.
        </p>
      </header>

      <form
        className="picker-paste"
        onSubmit={(e) => {
          e.preventDefault();
          const folder = cleanPath(typed);
          if (folder) open(folder);
        }}
      >
        <label htmlFor="picker-path">Folder path</label>
        <div>
          <input
            id="picker-path"
            type="text"
            value={typed}
            spellCheck={false}
            autoComplete="off"
            placeholder={String.raw`Paste a path, e.g. D:\Projects\my-app`}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="submit" className="button quiet" disabled={!cleanPath(typed)}>
            Go to folder
          </button>
        </div>
      </form>

      <div className="picker-location">
        <button
          type="button"
          className="button quiet"
          disabled={!listing.data?.parent && listing.data?.path === null}
          onClick={() => open(listing.data?.parent ?? '')}
        >
          Up one folder
        </button>
        <button
          type="button"
          className="button quiet"
          onClick={() => listing.data && open(listing.data.home)}
        >
          Home
        </button>
        <span className="code current-path" title={listing.data?.path ?? 'This computer'}>
          {listing.data?.path ?? 'This computer'}
        </span>
      </div>

      <ul className="folder-list" aria-label="Folders">
        {listing.isError && <li className="notice error">{listing.error.message}</li>}
        {listing.data?.folders.length === 0 && <li className="muted">No folders here.</li>}
        {listing.data?.folders.map((f) => (
          <li key={f.path}>
            <button
              type="button"
              className="folder"
              aria-pressed={chosen === f.path}
              onClick={() => setChosen(f.path)}
              onDoubleClick={() => open(f.path)}
            >
              <span className={`folder-mark ${f.isRepo ? 'repo' : ''}`} aria-hidden="true" />
              <span className="folder-name">{f.name}</span>
              {f.isRepo && <span className="muted">Git repository</span>}
            </button>
            <button
              type="button"
              className="link-button open-folder"
              aria-label={`Open ${f.name}`}
              onClick={() => open(f.path)}
            >
              Open
            </button>
          </li>
        ))}
      </ul>

      <section className="picker-preview" aria-live="polite">
        {target === null ? (
          <p className="muted">Choose a folder.</p>
        ) : inspection.isPending ? (
          <Loading label={`Looking at ${target}`} />
        ) : inspection.data ? (
          <>
            <p>
              <strong>{inspection.data.name}</strong>: {describeTypes(inspection.data.types)}.
            </p>
            {!SUPPORTED_FRAMEWORKS.some((f) => inspection.data.types.includes(f.type)) && (
              <p className="muted">
                LinkMap can still add it and find functions, but it links calls only for{' '}
                {SUPPORTED_FRAMEWORKS.map((f) => f.label).join(', ')}.
              </p>
            )}
            {already && <p className="muted">This folder is already in the workspace.</p>}
          </>
        ) : null}
        {add.isError && <p className="notice error">{add.error.message}</p>}
      </section>

      <footer className="actions">
        <button type="button" className="button quiet" onClick={props.onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button"
          disabled={target === null || already || add.isPending}
          onClick={() => target && add.mutate(target)}
        >
          {add.isPending ? (
            <>
              <Spinner /> Adding and scanning…
            </>
          ) : (
            'Add and scan'
          )}
        </button>
      </footer>
    </dialog>
  );
}

/** Trims whitespace and the quotes Windows adds with "Copy as path". */
function cleanPath(raw: string): string {
  return raw
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/[\\/]+$/, '').toLowerCase();
  return norm(a) === norm(b);
}
