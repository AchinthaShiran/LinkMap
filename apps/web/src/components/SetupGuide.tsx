import type { ScanResponse, WorkspaceResponse } from '@linkmap/api-contract';
import { useState } from 'react';
import { lineColour, plural } from '../format';
import { navigate } from '../router';
import { FolderPicker } from './FolderPicker';
import { describeTypes } from './Rail';

type StepState = 'done' | 'current' | 'todo';

/**
 * First run inside a workspace: add repositories, scan, then see what LinkMap found and where
 * to go next. Shown until the workspace has been scanned, and right after that first scan.
 */
export function SetupGuide(props: {
  workspace: WorkspaceResponse;
  scanning: boolean;
  scanError: Error | null;
  result: ScanResponse | null;
  onScan(): void;
  onAdded(): void;
  onFinish(view: 'map' | 'review'): void;
}) {
  const { workspace, result } = props;
  const [adding, setAdding] = useState(false);
  const repos = workspace.projects;
  const scanned = Boolean(result);
  const state = (step: 2 | 3 | 4): StepState => {
    const reached = repos.length === 0 ? 2 : scanned ? 4 : 3;
    return step < reached ? 'done' : step === reached ? 'current' : 'todo';
  };
  const stats = workspace.stats;
  const toCheck = stats.unresolved + (stats.byConfidence.inferred ?? 0);

  return (
    <div className="page">
      <div className="page-inner">
        <header className="page-head">
          <h1>Set up {workspace.name}</h1>
          <p>
            Add the repositories that make up this system, such as a web app and the API it calls.
            LinkMap reads their code on this computer and draws how they connect.
          </p>
        </header>

        <ol className="guide">
          <li className="guide-step" data-state="done">
            <span className="n">1</span>
            <h2>Create the workspace</h2>
            <div className="body">
              <span>{workspace.name} is created.</span>
            </div>
          </li>

          <li className="guide-step" data-state={state(2)}>
            <span className="n">2</span>
            <h2>Add repositories</h2>
            <div className="body">
              {repos.length > 0 && (
                <ul className="repo-dots" aria-label="Added repositories">
                  {repos.map((p) => (
                    <li
                      key={p.id}
                      style={{ '--line': lineColour(p.id, repos) } as React.CSSProperties}
                    >
                      <span>
                        <i aria-hidden="true" />
                        <strong>{p.name}</strong>
                        <span className="muted">{describeTypes(p.types)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <span>
                {repos.length === 0
                  ? 'Paste a folder path or browse to it. Add both sides of a call: the app that sends requests and the service that answers them.'
                  : repos.length === 1
                    ? 'Add the repository on the other side of its calls, so LinkMap can link them.'
                    : 'Add more now or later from the sidebar.'}
              </span>
              <div>
                <button
                  type="button"
                  className={repos.length === 0 ? 'button' : 'button quiet'}
                  onClick={() => setAdding(true)}
                >
                  {repos.length === 0 ? 'Add the first repository' : 'Add another repository'}
                </button>
              </div>
            </div>
          </li>

          <li className="guide-step" data-state={state(3)}>
            <span className="n">3</span>
            <h2>Scan the code</h2>
            <div className="body">
              <span>
                LinkMap reads each file, finds endpoints and the calls to them, and matches them up.
                Nothing leaves this computer.
              </span>
              {state(3) !== 'todo' && !scanned && (
                <div className="status-line">
                  <button
                    type="button"
                    className="button"
                    disabled={props.scanning || repos.length === 0}
                    onClick={props.onScan}
                  >
                    {props.scanning ? 'Scanning…' : 'Scan now'}
                  </button>
                  {props.scanning && (
                    <span className="muted">
                      Reading files and linking. This can take a minute.
                    </span>
                  )}
                </div>
              )}
              {props.scanError && (
                <p className="notice error">The scan stopped: {props.scanError.message}</p>
              )}
            </div>
          </li>

          <li className="guide-step" data-state={state(4)}>
            <span className="n">4</span>
            <h2>See what LinkMap found</h2>
            <div className="body">
              {result ? (
                <>
                  <div className="trace-summary">
                    <div>
                      <strong>{result.indexed}</strong>
                      <span className="muted">files read</span>
                    </div>
                    <div>
                      <strong>{stats.crossProject}</strong>
                      <span className="muted">links between repositories</span>
                    </div>
                    <div>
                      <strong style={toCheck > 0 ? { color: 'var(--warn)' } : undefined}>
                        {toCheck}
                      </strong>
                      <span className="muted">to check</span>
                    </div>
                  </div>
                  {result.errors.length + result.syntaxErrors.length > 0 && (
                    <p className="notice">
                      {plural(result.errors.length + result.syntaxErrors.length, 'file')} could not
                      be read fully. The rest of the map is complete.
                    </p>
                  )}
                  <div className="actions">
                    <button type="button" className="button" onClick={() => props.onFinish('map')}>
                      Open the map
                    </button>
                    {toCheck > 0 && (
                      <button
                        type="button"
                        className="button quiet"
                        onClick={() => props.onFinish('review')}
                      >
                        Check {plural(toCheck, 'link')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="button quiet"
                      onClick={() => navigate({ page: 'settings' })}
                    >
                      Connect AI or Claude Code
                    </button>
                  </div>
                </>
              ) : (
                <span>A summary appears here after the scan.</span>
              )}
            </div>
          </li>
        </ol>
      </div>

      {adding && (
        <FolderPicker
          workspaceName={workspace.name}
          existing={repos.map((p) => p.rootPath)}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            props.onAdded();
          }}
        />
      )}
    </div>
  );
}
