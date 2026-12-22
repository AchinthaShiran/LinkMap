import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { reviewRequest } from '../review-request';
import { Spinner } from './Loading';

/** One-click connection for Claude Code; the terminal command stays as a fallback. */
export function ClaudeCodeConnect() {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['claude-code'], queryFn: api.claudeCode });
  const connect = useMutation({
    mutationFn: api.connectClaudeCode,
    onSuccess: (data) => client.setQueryData(['claude-code'], data),
  });
  const s = status.data;
  const connected = s?.connected ?? false;
  return (
    <div>
      {status.isPending ? (
        <div className="skeleton" style={{ height: '1.5rem', width: '18rem' }} />
      ) : !s?.installed ? (
        <p className="muted">
          Claude Code isn't installed on this computer, or isn't on the PATH LinkMap started with.
          Install it, restart LinkMap, then come back.
        </p>
      ) : connected ? (
        <div className="status-line">
          <span className="status-dot ok" />
          Connected. Claude Code calls LinkMap directly whenever it needs your map or memory.
        </div>
      ) : (
        <>
          <p className="muted">
            Registers LinkMap with Claude Code for your user, so every Claude Code session can reach
            it. Claude Code runs on your Claude plan; no API key is needed.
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
  );
}

/** Optional: let any connected agent record picks for uncertain links. */
export function ReviewSteps(props: { allowed: boolean; first: number }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <li className="guide-step" data-state={props.allowed ? 'done' : 'current'}>
        <span className="n">{props.first}</span>
        <h2>Let agents check uncertain links</h2>
        <div className="body">
          <span>
            {props.allowed
              ? 'At least one workspace allows AI link checks.'
              : 'Open the workspace, go to Workspace settings, and turn on "AI may check uncertain links".'}
          </span>
        </div>
      </li>
      <li className="guide-step" data-state={props.allowed ? 'current' : 'todo'}>
        <span className="n">{props.first + 1}</span>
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
    </>
  );
}
