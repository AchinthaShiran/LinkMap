import type { PendingAction } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { timeAgo } from '../format';
import { Icon } from './Icon';
import { Loading, Spinner } from './Loading';

const KIND: Record<PendingAction['kind'], string> = {
  edit_file: 'File edit',
  create_file: 'New file',
  decide_link: 'Link decision',
};

/** Agent actions that wait for a person: approve runs them, decline drops them. */
export function ApprovalsView() {
  const ws = useWorkspace();
  const list = useQuery({ queryKey: ws.key('approvals'), queryFn: ws.api.approvals });
  const [done, setDone] = useState<string[]>([]);
  const items = list.data ?? [];

  return (
    <div className="page approvals">
      <div className="page-inner">
        <header className="page-head">
          <h1>Approvals</h1>
          <p>
            Changes an agent such as Claude Code asked to make, when it couldn't ask you in the chat
            or you didn't answer there. Nothing changes until you approve it.
          </p>
        </header>

        {done.length > 0 && (
          <ul className="approval-log" aria-live="polite">
            {done.map((m) => (
              <li key={m}>
                <Icon name="check" size={14} /> {m}
              </li>
            ))}
          </ul>
        )}

        {list.isPending ? (
          <Loading label="Loading approvals" />
        ) : list.isError ? (
          <p className="notice error">{list.error.message}</p>
        ) : items.length === 0 ? (
          <div className="empty-note">
            <h2>Nothing waiting</h2>
            <p className="muted">
              When Claude Code wants to edit a file or settle a link, it asks you in the chat first.
              Anything left unanswered shows up here.
            </p>
          </div>
        ) : (
          <ul className="approval-list">
            {items.map((a) => (
              <ApprovalCard key={a.id} action={a} onDone={(m) => setDone((d) => [m, ...d])} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ApprovalCard(props: { action: PendingAction; onDone(message: string): void }) {
  const { action } = props;
  const ws = useWorkspace();
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (approve: boolean) => ws.api.resolveApproval(action.id, approve),
    onSuccess: (r) => {
      props.onDone(r.message);
      void client.invalidateQueries({ queryKey: ws.key() });
    },
    onError: () => void client.invalidateQueries({ queryKey: ws.key('approvals') }),
  });
  const p = action.payload;
  return (
    <li className="approval">
      <div className="approval-head">
        <span className="approval-kind">{KIND[action.kind]}</span>
        <span className="muted">
          Asked by {action.requestedBy}, {timeAgo(action.createdAt)}
        </span>
      </div>
      <h2>{action.summary}</h2>
      {action.kind === 'edit_file' && (
        <div className="diff">
          <pre className="code-block removed">{String(p.oldText ?? '')}</pre>
          <pre className="code-block added">{String(p.newText ?? '')}</pre>
        </div>
      )}
      {action.kind === 'create_file' && (
        <pre className="code-block added">{String(p.newText ?? '')}</pre>
      )}
      {decide.error && <p className="notice error">{decide.error.message}</p>}
      <div className="approval-actions">
        <button
          type="button"
          className="button ok"
          disabled={decide.isPending}
          onClick={() => decide.mutate(true)}
        >
          {decide.isPending && decide.variables ? <Spinner /> : <Icon name="check" size={14} />}
          Approve
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={decide.isPending}
          onClick={() => decide.mutate(false)}
        >
          {decide.isPending && !decide.variables && <Spinner />}
          Decline
        </button>
      </div>
    </li>
  );
}
