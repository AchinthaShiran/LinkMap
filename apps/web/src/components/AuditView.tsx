import type { AuditEntry } from '@linkmap/api-contract';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { timeAgo } from '../format';
import { Loading } from './Loading';

const WHO: { id: string; label: string }[] = [
  { id: '', label: 'Everyone' },
  { id: 'owner', label: 'You' },
  { id: 'agent', label: 'Agents' },
  { id: 'ai', label: 'LinkMap AI' },
];

const WHAT: { id: string; label: string }[] = [
  { id: '', label: 'Everything' },
  { id: 'auth.', label: 'Sign-ins' },
  { id: 'mcp.change.', label: 'Agent changes' },
  { id: 'mcp.read.', label: 'Agent reads' },
  { id: 'ai.', label: 'AI spend' },
  { id: 'POST', label: 'Your changes' },
];

/** Plain names for the API routes people change things through. */
const ROUTES: [RegExp, string][] = [
  [/^POST \/workspaces$/, 'Created a workspace'],
  [/^DELETE \/workspaces\/:id$/, 'Removed a workspace'],
  [/^POST \/w\/:id\/projects$/, 'Added a repository'],
  [/^DELETE \/w\/:id\/projects/, 'Removed a repository'],
  [/^POST \/w\/:id\/scan$/, 'Scanned'],
  [/\/decisions/, 'Decided a link'],
  [/\/approvals\/:actionId$/, 'Answered an agent request'],
  [/^PUT \/assistant$/, 'Changed AI settings'],
  [/\/credentials/, 'Changed a saved key'],
  [/\/ai-check$/, 'Started an AI link check'],
  [/\/assistant\/claude-code$/, 'Connected Claude Code'],
  [/\/assistant\/chat$/, 'Asked the assistant'],
  [/\/ignore/, 'Ignored calls'],
];

const AUTH: Record<string, string> = {
  'auth.account_created': 'Created the account',
  'auth.signed_in': 'Signed in',
  'auth.sign_in_failed': 'Wrong password',
  'auth.signed_out': 'Signed out',
  'auth.password_changed': 'Changed the password',
  'auth.password_change_failed': 'Password change failed',
  'ai.link_check': 'Ran an AI link check',
};

function describe(e: AuditEntry): string {
  if (AUTH[e.action]) return AUTH[e.action] as string;
  const mcp = /^mcp\.(read|change)\.(.+)$/.exec(e.action);
  if (mcp) return `${mcp[1] === 'read' ? 'Read with' : 'Changed with'} ${mcp[2]}`;
  return ROUTES.find(([re]) => re.test(e.action))?.[1] ?? e.action;
}

function who(e: AuditEntry): string {
  if (e.actorKind === 'agent') return `Agent: ${e.actor}`;
  if (e.actorKind === 'ai') return e.actor;
  return e.actor;
}

function summary(e: AuditEntry): string | null {
  const d = e.detail ?? {};
  if (e.action === 'ai.link_check') {
    return `${d.checked ?? 0} calls checked, ${d.suggested ?? 0} picks, ${d.tokens ?? 0} tokens`;
  }
  if (typeof d.error === 'string') return d.error;
  return e.target;
}

/** Everything people, agents and LinkMap's AI did, newest first. */
export function AuditView() {
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const log = useInfiniteQuery({
    queryKey: ['audit', actor, action],
    queryFn: ({ pageParam }) => api.audit({ before: pageParam, actor, action }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length < 100 ? undefined : last.at(-1)?.id),
  });
  const entries = log.data?.pages.flat() ?? [];

  return (
    <div className="page audit">
      <div className="page-inner">
        <h1>Audit trail</h1>
        <p className="muted">
          Every sign-in, every change you or an agent made, every file an agent read and every AI
          check with its token count. Passwords and keys are never recorded.
        </p>
        <AuditKeeping actor={actor} action={action} />
        <div className="audit-filters">
          <label>
            Who
            <select value={actor} onChange={(e) => setActor(e.target.value)}>
              {WHO.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            What
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              {WHAT.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {log.isPending ? (
          <Loading label="Loading the audit trail" />
        ) : log.isError ? (
          <p className="form-error">{log.error.message}</p>
        ) : entries.length === 0 ? (
          <p className="muted">Nothing recorded yet for this filter.</p>
        ) : (
          <table className="audit-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">On</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <AuditRow
                  key={e.id}
                  entry={e}
                  open={open === e.id}
                  onToggle={() => setOpen(open === e.id ? null : e.id)}
                />
              ))}
            </tbody>
          </table>
        )}
        {log.hasNextPage && (
          <button
            type="button"
            className="button quiet"
            disabled={log.isFetchingNextPage}
            onClick={() => void log.fetchNextPage()}
          >
            {log.isFetchingNextPage ? 'Loading…' : 'Show older entries'}
          </button>
        )}
      </div>
    </div>
  );
}

function AuditRow(props: { entry: AuditEntry; open: boolean; onToggle(): void }) {
  const e = props.entry;
  return (
    <>
      <tr className={e.ok ? undefined : 'failed'}>
        <td>
          <time dateTime={e.at} title={new Date(e.at).toLocaleString()}>
            {timeAgo(e.at)}
          </time>
        </td>
        <td data-kind={e.actorKind}>{who(e)}</td>
        <td>
          <button
            type="button"
            className="link"
            aria-expanded={props.open}
            onClick={props.onToggle}
          >
            {describe(e)}
          </button>
          {!e.ok && <span className="audit-failed">failed</span>}
        </td>
        <td className="code">{summary(e) ?? e.workspace ?? ''}</td>
      </tr>
      {props.open && (
        <tr className="audit-detail">
          <td colSpan={4}>
            <dl>
              <dt>Time</dt>
              <dd>{new Date(e.at).toLocaleString()}</dd>
              <dt>Action</dt>
              <dd className="code">{e.action}</dd>
              {e.workspace && (
                <>
                  <dt>Workspace</dt>
                  <dd className="code">{e.workspace}</dd>
                </>
              )}
            </dl>
            {e.detail && <pre>{JSON.stringify(e.detail, null, 2)}</pre>}
          </td>
        </tr>
      )}
    </>
  );
}

const KEEP_LABEL: Record<number, string> = {
  30: '30 days',
  90: '90 days',
  365: '1 year',
  0: 'Forever',
};

/** How long entries are kept, and downloads of what the filters show. */
function AuditKeeping(props: { actor: string; action: string }) {
  const client = useQueryClient();
  const settings = useQuery({ queryKey: ['audit-settings'], queryFn: api.auditSettings });
  const save = useMutation({
    mutationFn: api.setAuditRetention,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['audit-settings'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
  const query = { actor: props.actor, action: props.action };
  return (
    <div className="audit-keeping">
      <label>
        Keep entries for
        <select
          value={settings.data?.retentionDays ?? 90}
          disabled={!settings.data || save.isPending}
          onChange={(e) => {
            const days = Number(e.target.value);
            const shorter =
              days !== 0 &&
              (settings.data?.retentionDays === 0 || days < (settings.data?.retentionDays ?? 90));
            if (shorter && !window.confirm(`Delete entries older than ${KEEP_LABEL[days]} now?`))
              return;
            save.mutate(days);
          }}
        >
          {(settings.data?.choices ?? [30, 90, 365, 0]).map((d) => (
            <option key={d} value={d}>
              {KEEP_LABEL[d] ?? `${d} days`}
            </option>
          ))}
        </select>
      </label>
      {settings.data && (
        <span className="muted">{settings.data.entries.toLocaleString()} entries stored</span>
      )}
      <span className="spacer" />
      <a className="button quiet small" href={api.auditExportUrl('csv', query)} download>
        Download CSV
      </a>
      <a className="button quiet small" href={api.auditExportUrl('json', query)} download>
        Download JSON
      </a>
      {save.error && <p className="form-error">{save.error.message}</p>}
    </div>
  );
}
