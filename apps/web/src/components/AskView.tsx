import type { ChatEvent, ChatMessage, EditProposal } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, useWorkspace } from '../api';
import { navigate } from '../router';
import { Markdown } from './Markdown';

type Step = {
  kind: 'step';
  id: string;
  name: string;
  input: Record<string, unknown>;
  state: 'running' | 'done' | 'failed';
  preview?: string;
};
type ProposalItem = {
  kind: 'proposal';
  edit: EditProposal;
  state: 'open' | 'applying' | 'applied' | 'dismissed';
  message?: string;
};
type Item = { kind: 'text'; text: string } | Step | ProposalItem | { kind: 'notice'; text: string };

type Turn =
  | { role: 'user'; text: string }
  | { role: 'assistant'; items: Item[]; error?: string; streaming: boolean };

const STARTERS = [
  'Which backend endpoints does each app call?',
  'What would break if I changed the orders endpoint?',
  'Which calls have no matching endpoint, and why?',
];

export function AskView(props: { hidden: boolean; workspaceName: string }) {
  const ws = useWorkspace();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const provider = info.data?.providers.find((p) => p.id === info.data?.settings.provider);
  const editsAllowed = info.data?.settings.allowEdits.includes(ws.id) ?? false;
  const model = provider
    ? info.data?.settings.models[provider.id] || provider.defaultModel || 'no model chosen'
    : '';

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the conversation grows
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [turns]);

  const updateLast = (change: (turn: Extract<Turn, { role: 'assistant' }>) => void) =>
    setTurns((all) => {
      const next = [...all];
      const last = next.at(-1);
      if (last?.role !== 'assistant') return all;
      const copy = { ...last, items: [...last.items] };
      change(copy);
      next[next.length - 1] = copy;
      return next;
    });

  const onEvent = (event: ChatEvent) => {
    switch (event.type) {
      case 'text':
        updateLast((t) => {
          const last = t.items.at(-1);
          if (last?.kind === 'text')
            t.items[t.items.length - 1] = { ...last, text: last.text + event.text };
          else t.items.push({ kind: 'text', text: event.text });
        });
        break;
      case 'tool':
        updateLast((t) => {
          t.items.push({
            kind: 'step',
            id: event.id,
            name: event.name,
            input: (event.input ?? {}) as Record<string, unknown>,
            state: 'running',
          });
        });
        break;
      case 'tool_result':
        updateLast((t) => {
          t.items = t.items.map((item) =>
            item.kind === 'step' && item.id === event.id
              ? { ...item, state: event.isError ? 'failed' : 'done', preview: event.preview }
              : item,
          );
        });
        break;
      case 'proposal':
        updateLast((t) => {
          t.items.push({ kind: 'proposal', edit: event.edit, state: 'open' });
        });
        break;
      case 'notice':
        updateLast((t) => {
          t.items.push({ kind: 'notice', text: event.text });
        });
        break;
      case 'done':
        setHistory(event.messages);
        break;
      case 'error':
        updateLast((t) => {
          t.error = event.message;
        });
        break;
    }
  };

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || running) return;
    const controller = new AbortController();
    setRunning(controller);
    setDraft('');
    setTurns((all) => [
      ...all,
      { role: 'user', text: question },
      { role: 'assistant', items: [], streaming: true },
    ]);
    const messages: ChatMessage[] = [
      ...history,
      { role: 'user', parts: [{ type: 'text', text: question }] },
    ];
    try {
      await ws.api.chat(messages, onEvent, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        updateLast((t) => {
          t.error = error instanceof Error ? error.message : String(error);
        });
      }
    } finally {
      updateLast((t) => {
        t.streaming = false;
      });
      setRunning(null);
    }
  };

  const setProposal = (id: string, change: Partial<ProposalItem>) =>
    setTurns((all) =>
      all.map((turn) =>
        turn.role === 'assistant'
          ? {
              ...turn,
              items: turn.items.map((item) =>
                item.kind === 'proposal' && item.edit.id === id ? { ...item, ...change } : item,
              ),
            }
          : turn,
      ),
    );

  const apply = async (edit: EditProposal) => {
    setProposal(edit.id, { state: 'applying' });
    try {
      const { message } = await ws.api.applyEdit({
        repository: edit.repository,
        path: edit.path,
        newText: edit.newText,
        ...(edit.oldText !== undefined ? { oldText: edit.oldText } : {}),
      });
      setProposal(edit.id, { state: 'applied', message });
    } catch (error) {
      setProposal(edit.id, {
        state: 'open',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <section className="ask" hidden={props.hidden} aria-label="Ask about this workspace">
      <header className="ask-head">
        <h1>Ask about {props.workspaceName}</h1>
        {provider && (
          <span className="muted">
            {provider.label}, {model}
          </span>
        )}
        <span className="spacer" />
        {turns.length > 0 && (
          <button
            type="button"
            className="button quiet"
            disabled={running !== null}
            onClick={() => {
              setTurns([]);
              setHistory([]);
            }}
          >
            New conversation
          </button>
        )}
        <button
          type="button"
          className="button quiet"
          onClick={() => navigate({ page: 'settings' })}
        >
          AI and agents
        </button>
      </header>

      <div className="ask-log" aria-live="polite">
        {provider && !provider.ready && (
          <div className="ask-setup">
            <p>
              <strong>{provider.summary}.</strong> {provider.problems.join(' ')}
            </p>
            <button type="button" className="button" onClick={() => navigate({ page: 'settings' })}>
              Open assistant settings
            </button>
          </div>
        )}

        {turns.length === 0 ? (
          <div className="ask-empty">
            <p>
              The assistant reads this workspace's map and its code to answer. It names the
              repository and file behind each answer.
              {editsAllowed
                ? ' It can also propose file changes; nothing is written until you apply one.'
                : ' File changes are off in Workspace settings, so it describes changes instead of proposing them.'}
            </p>
            <ul className="starters">
              {STARTERS.map((s) => (
                <li key={s}>
                  <button type="button" className="starter" onClick={() => void send(s)}>
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          turns.map((turn, n) =>
            turn.role === 'user' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: turns are only appended
              <div key={n} className="turn user">
                <p>{turn.text}</p>
              </div>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: turns are only appended
              <div key={n} className="turn assistant">
                <AssistantTurn
                  turn={turn}
                  editsAllowed={editsAllowed}
                  onApply={(edit) => void apply(edit)}
                  onDismiss={(id) => setProposal(id, { state: 'dismissed' })}
                />
              </div>
            ),
          )
        )}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <label className="visually-hidden" htmlFor="ask-input">
          Your question
        </label>
        <textarea
          id="ask-input"
          rows={2}
          value={draft}
          placeholder="Ask how the repositories connect, or what to change"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
        />
        {running ? (
          <button type="button" className="button" onClick={() => running.abort()}>
            Stop
          </button>
        ) : (
          <button
            type="submit"
            className="button"
            disabled={!draft.trim() || provider?.ready === false}
          >
            Ask
          </button>
        )}
      </form>
    </section>
  );
}

function AssistantTurn(props: {
  turn: Extract<Turn, { role: 'assistant' }>;
  editsAllowed: boolean;
  onApply(edit: EditProposal): void;
  onDismiss(id: string): void;
}) {
  const { turn } = props;
  // Consecutive steps share one route line.
  const groups: (Item | Step[])[] = [];
  for (const item of turn.items) {
    const last = groups.at(-1);
    if (item.kind === 'step' && Array.isArray(last)) last.push(item);
    else groups.push(item.kind === 'step' ? [item] : item);
  }
  const working = turn.streaming && !turn.items.some((i) => i.kind === 'text');
  return (
    <>
      {groups.map((group, n) =>
        Array.isArray(group) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
          <ol key={n} className="route" aria-label="Lookups">
            {group.map((step) => (
              <li key={step.id} className={`stop ${step.state}`} title={step.preview}>
                {describeStep(step)}
                {step.state === 'failed' && <span className="stop-note"> did not work</span>}
              </li>
            ))}
          </ol>
        ) : group.kind === 'text' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
          <Markdown key={n} text={group.text} />
        ) : group.kind === 'notice' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
          <p key={n} className="notice">
            {group.text}
          </p>
        ) : group.kind === 'proposal' ? (
          <ProposalCard
            key={group.edit.id}
            item={group}
            editsAllowed={props.editsAllowed}
            onApply={props.onApply}
            onDismiss={props.onDismiss}
          />
        ) : null,
      )}
      {working && <p className="muted thinking">Looking through the map…</p>}
      {turn.error && <p className="form-error">{turn.error}</p>}
    </>
  );
}

function ProposalCard(props: {
  item: ProposalItem;
  editsAllowed: boolean;
  onApply(edit: EditProposal): void;
  onDismiss(id: string): void;
}) {
  const { edit, state } = props.item;
  if (state === 'dismissed') {
    return <p className="notice">Dismissed the change to {edit.path}.</p>;
  }
  const creating = edit.oldText === undefined;
  return (
    <div className="proposal">
      <p className="proposal-title">
        {creating ? 'New file' : 'Change to'}{' '}
        <code>
          {edit.repository}/{edit.path}
        </code>
      </p>
      <Diff before={edit.oldText ?? ''} after={edit.newText} />
      {state === 'applied' ? (
        <p className="proposal-done">{props.item.message} Scan again to update the map.</p>
      ) : (
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={state === 'applying' || !props.editsAllowed}
            onClick={() => props.onApply(edit)}
          >
            {state === 'applying' ? 'Applying…' : creating ? 'Create file' : 'Apply change'}
          </button>
          <button type="button" className="button quiet" onClick={() => props.onDismiss(edit.id)}>
            Dismiss
          </button>
          {props.item.message && <span className="form-error">{props.item.message}</span>}
        </div>
      )}
    </div>
  );
}

/** Lines removed and added, without the lines both versions share at the start and end. */
function Diff({ before, after }: { before: string; after: string }) {
  const a = before === '' ? [] : before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const removed = a.slice(start, endA);
  const added = b.slice(start, endB);
  return (
    <pre className="diff">
      {removed.map((line, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static lines
        <span key={`r${n}`} className="del">
          {`- ${line}\n`}
        </span>
      ))}
      {added.map((line, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static lines
        <span key={`a${n}`} className="add">
          {`+ ${line}\n`}
        </span>
      ))}
      {removed.length === 0 && added.length === 0 && <span>No difference</span>}
    </pre>
  );
}

function describeStep(step: Step): string {
  const i = step.input;
  const s = (key: string) => (typeof i[key] === 'string' ? (i[key] as string) : '');
  switch (step.name) {
    case 'search':
      return `Searched the map for “${s('query')}”`;
    case 'get_node':
      return `Opened ${s('node')}`;
    case 'impact':
      return `Checked what depends on ${s('node')}`;
    case 'trace':
      return `Traced a route from ${s('from')} to ${s('to')}`;
    case 'links_between':
      return `Listed calls from ${s('from_repository')} to ${s('to_repository')}`;
    case 'unresolved_calls':
      return 'Listed calls without a matching endpoint';
    case 'outside_services':
      return 'Listed databases and services outside the workspace';
    case 'read_file':
      return `Read ${s('repository')}/${s('path')}`;
    case 'find_in_files':
      return `Searched ${s('repository')} for “${s('text')}”`;
    case 'list_repositories':
      return 'Listed the repositories';
    case 'list_workspaces':
      return 'Listed the workspaces';
    case 'edit_file':
      return `Prepared a change to ${s('path')}`;
    case 'create_file':
      return `Prepared a new file ${s('path')}`;
    default:
      return step.name;
  }
}
