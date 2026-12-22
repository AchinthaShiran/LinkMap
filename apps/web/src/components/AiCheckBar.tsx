import type { LinkCheckEvent, ReviewItem } from '@linkmap/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { navigate } from '../router';

const STOPPED: Record<Extract<LinkCheckEvent, { type: 'stopped' }>['reason'], string> = {
  run_budget: 'reached the token budget for one run',
  monthly_cap: 'reached the monthly token cap',
  aborted: 'stopped',
};

/** "Check with AI" at the top of the review list: cost first, then progress, then a summary. */
export function AiCheckBar() {
  const ws = useWorkspace();
  const client = useQueryClient();
  const status = useQuery({ queryKey: ws.key('ai-check'), queryFn: ws.api.aiCheckStatus });
  const [running, setRunning] = useState<AbortController | null>(null);
  const [progress, setProgress] = useState<{
    checked: number;
    total: number;
    tokens: number;
  } | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const s = status.data;
  if (!s) return null;

  const run = async () => {
    const controller = new AbortController();
    setRunning(controller);
    setSummary(null);
    setError(null);
    setProgress({ checked: 0, total: s.willCheck, tokens: 0 });
    let stopped = '';
    try {
      await ws.api.aiCheck((event) => {
        if (event.type === 'progress') setProgress(event);
        else if (event.type === 'stopped')
          stopped = ` It ${STOPPED[event.reason]}; ${event.notChecked} not checked.`;
        else if (event.type === 'error') setError(event.message);
        else if (event.type === 'done') {
          setSummary(
            `Checked ${event.checked}: ${event.suggested} likely link${event.suggested === 1 ? '' : 's'}, ${event.none} with no fitting endpoint${event.skipped > 0 ? `, ${event.skipped} unanswered` : ''}. Used ${event.tokens.toLocaleString()} tokens.${stopped}`,
          );
        }
      }, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
      setProgress(null);
      await client.invalidateQueries({ queryKey: ws.key() });
    }
  };

  if (!s.allowed) {
    return (
      <div className="ai-check off">
        <p className="muted">
          An AI model can check the calls LinkMap is unsure about.{' '}
          <button
            type="button"
            className="link-button inline"
            onClick={() => navigate({ page: 'settings' })}
          >
            Turn on AI checks
          </button>{' '}
          for this workspace, or let a coding agent do it over MCP.
        </p>
      </div>
    );
  }

  const left = s.limits.monthlyTokens - s.usedThisMonth;
  return (
    <div className="ai-check" aria-live="polite">
      {running && progress ? (
        <>
          <p>
            Checking {progress.checked} of {progress.total}… {progress.tokens.toLocaleString()}{' '}
            tokens so far
          </p>
          <progress max={progress.total} value={progress.checked} />
          <button type="button" className="button quiet" onClick={() => running.abort()}>
            Stop
          </button>
        </>
      ) : (
        <>
          <p>
            {s.eligible === 0
              ? 'Nothing to check with AI: every uncertain call has an answer or no candidates.'
              : `${s.willCheck} uncertain call${s.willCheck === 1 ? '' : 's'} to check${
                  s.eligible > s.willCheck ? ` (of ${s.eligible}; limit per run)` : ''
                }, up to about ${s.estimatedTokens.toLocaleString()} tokens with ${s.provider.label}, ${s.provider.model}.`}
          </p>
          <p className="muted">
            {s.usedThisMonth.toLocaleString()} of {s.limits.monthlyTokens.toLocaleString()} tokens
            used this month.
          </p>
          {!s.provider.ready && <p className="form-error">{s.provider.summary}</p>}
          <button
            type="button"
            className="button"
            disabled={s.willCheck === 0 || !s.provider.ready || left <= 0}
            onClick={() => void run()}
          >
            Check with AI
          </button>
        </>
      )}
      {summary && <p>{summary}</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}

/** What the AI said about a call, shown on its review item. */
export function AiNote({ ai }: { ai: NonNullable<ReviewItem['ai']> }) {
  const who = ai.by === 'mcp-agent' ? `${ai.model} (over MCP)` : ai.model;
  return (
    <p className="ai-note">
      <span className="ai-tag">AI</span>{' '}
      {ai.choice ? 'Suggested this link' : 'Found no fitting endpoint'} ({who}, {ai.confidence}{' '}
      confidence): {ai.reason}
    </p>
  );
}
