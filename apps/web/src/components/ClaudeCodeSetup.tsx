import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { reviewRequest } from '../review-request';
import { Spinner } from './Loading';

/** Guided setup for Claude Code: connect, allow, then run the review command. */
export function ClaudeCodeSetup(props: { allowed: boolean; onAllow(): void }) {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['claude-code'], queryFn: api.claudeCode });
  const connect = useMutation({
    mutationFn: api.connectClaudeCode,
    onSuccess: (data) => client.setQueryData(['claude-code'], data),
  });
  const [copied, setCopied] = useState(false);
  const s = status.data;
  const connected = s?.connected ?? false;
  return (
    <ol className="guide">
      <li className="guide-step" data-state={connected ? 'done' : 'current'}>
        <span className="n">1</span>
        <h2>Connect LinkMap to Claude Code</h2>
        <div className="body">
          {status.isPending ? (
            <div className="skeleton" style={{ height: '1.5rem', width: '18rem' }} />
          ) : !s?.installed ? (
            <p className="muted">
              Claude Code isn't installed on this computer, or isn't on the PATH LinkMap started
              with. Install it, restart LinkMap, then come back.
            </p>
          ) : connected ? (
            <div className="status-line">
              <span className="status-dot ok" />
              Connected. Claude Code starts LinkMap's tools when it needs them.
            </div>
          ) : (
            <>
              <p className="muted">
                Adds LinkMap as an MCP server for your user in Claude Code. Its work counts against
                your Claude plan, not an API key.
              </p>
              <div className="status-line">
                <button
                  type="button"
                  className="button"
                  disabled={connect.isPending || !s.canConnect}
                  onClick={() => connect.mutate()}
                >
                  {connect.isPending ? (
                    <>
                      <Spinner /> Connecting…
                    </>
                  ) : (
                    'Connect Claude Code'
                  )}
                </button>
                {!s.canConnect && (
                  <span className="muted">
                    Start LinkMap with the linkmap command to connect from here.
                  </span>
                )}
              </div>
            </>
          )}
          {connect.error && <p className="form-error">{connect.error.message}</p>}
        </div>
      </li>
      <li
        className="guide-step"
        data-state={props.allowed ? 'done' : connected ? 'current' : 'todo'}
      >
        <span className="n">2</span>
        <h2>Allow it to record link picks</h2>
        <div className="body">
          <span>
            {props.allowed
              ? 'At least one workspace allows AI link checks.'
              : 'Tick the workspaces Claude Code may record picks for, in the AI link checks tab.'}
          </span>
          {!props.allowed && (
            <div>
              <button type="button" className="button quiet small" onClick={props.onAllow}>
                Go to AI link checks
              </button>
            </div>
          )}
        </div>
      </li>
      <li className="guide-step" data-state={connected && props.allowed ? 'current' : 'todo'}>
        <span className="n">3</span>
        <h2>Ask your agent to review</h2>
        <div className="body">
          <span>
            Paste this request into the chat of any agent connected to LinkMap. It fetches the links
            waiting for a check and records a pick for each; the picks show up in the review queue
            as it works.
          </span>
          <blockquote className="request">{reviewRequest()}</blockquote>
          <div className="status-line">
            <button
              type="button"
              className="button quiet small"
              onClick={() =>
                void navigator.clipboard.writeText(reviewRequest()).then(() => setCopied(true))
              }
            >
              {copied ? 'Copied' : 'Copy request'}
            </button>
            <span className="muted">
              In the terminal you can also type <code>/mcp__linkmap__review_links</code>.
            </span>
          </div>
        </div>
      </li>
    </ol>
  );
}
