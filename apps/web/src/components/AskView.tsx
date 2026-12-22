import type {
  AssistantProviderId,
  ChatEvent,
  ChatMessage,
  EditProposal,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, useWorkspace } from '../api';
import { loadSessions, type StoredSession, saveSessions, titleFrom, when } from '../ask-sessions';
import { navigate } from '../router';
import { Icon } from './Icon';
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

type Session = StoredSession<Turn, ChatMessage>;

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const STARTERS = [
  'Which backend endpoints does each app call?',
  'What would break if I changed the orders endpoint?',
  'Which calls have no matching endpoint, and why?',
];

/**
 * The Ask chat, docked over the right edge of the workspace. It stays mounted while closed, so
 * the conversation survives switching views.
 */
export function AskView(props: { open: boolean; onClose(): void; workspaceName: string }) {
  const ws = useWorkspace();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [sessions, setSessions] = useState<Session[]>(() => loadSessions(ws.id));
  const [current, setCurrent] = useState<string>(newId);
  const [showList, setShowList] = useState(false);
  const title = sessions.find((x) => x.id === current)?.title ?? 'New conversation';

  // A different workspace has its own conversations.
  useEffect(() => {
    setSessions(loadSessions(ws.id));
    setTurns([]);
    setHistory([]);
    setCurrent(newId());
    setShowList(false);
  }, [ws.id]);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState<AbortController | null>(null);

  // Keep the conversation once an answer finishes, so it can be reopened later.
  // biome-ignore lint/correctness/useExhaustiveDependencies: save when an answer completes
  useEffect(() => {
    if (running || turns.length === 0) return;
    const first = turns.find((t) => t.role === 'user');
    setSessions((all) => {
      const old = all.find((x) => x.id === current);
      const session: Session = {
        id: current,
        title: old?.title ?? titleFrom(first?.role === 'user' ? first.text : 'Conversation'),
        updated: Date.now(),
        turns,
        history,
      };
      const next = [session, ...all.filter((x) => x.id !== current)];
      saveSessions(ws.id, next);
      return next;
    });
  }, [running, history]);

  const startNew = () => {
    setTurns([]);
    setHistory([]);
    setCurrent(newId());
    setShowList(false);
    inputRef.current?.focus();
  };
  const open = (session: Session) => {
    setTurns(session.turns.map((t) => (t.role === 'assistant' ? { ...t, streaming: false } : t)));
    setHistory(session.history);
    setCurrent(session.id);
    setShowList(false);
  };
  const change = (next: Session[]) => {
    setSessions(next);
    saveSessions(ws.id, next);
  };
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Focus the question box on open; Escape closes the panel.
  useEffect(() => {
    if (!props.open) return;
    inputRef.current?.focus();
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [props.open, props.onClose]);

  // The question box grows with its text, up to a limit set in CSS.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resize whenever the text changes
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
    // Scroll only once the text is taller than the box may grow (max-height in CSS).
    box.style.overflowY = box.scrollHeight > box.clientHeight + 1 ? 'auto' : 'hidden';
  }, [draft]);

  const provider = info.data?.providers.find((p) => p.id === info.data?.settings.provider);
  const editsAllowed = info.data?.settings.allowEdits.includes(ws.id) ?? false;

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
    <aside
      className="ask-dock"
      hidden={!props.open}
      aria-label={`Ask about ${props.workspaceName}`}
    >
      <header className="ask-head">
        <button
          type="button"
          className="ask-title"
          aria-expanded={showList}
          aria-controls="ask-sessions"
          title="Conversations"
          onClick={() => setShowList((v) => !v)}
        >
          <Icon name="history" size={16} />
          <span className="ask-title-text">
            <span className="ask-title-name">{showList ? 'Conversations' : title}</span>
            <span className="muted">Ask · {props.workspaceName}</span>
          </span>
          <Icon name="chevron" size={14} />
        </button>
        <button
          type="button"
          className="icon-nav"
          aria-label="New conversation"
          title="New conversation"
          disabled={running !== null || (turns.length === 0 && !showList)}
          onClick={startNew}
        >
          <Icon name="plus" size={17} />
        </button>
        <button
          type="button"
          className="icon-nav"
          aria-label="AI and agents settings"
          title="AI and agents settings"
          onClick={() => navigate({ page: 'settings' })}
        >
          <Icon name="settings" size={17} />
        </button>
        <button
          type="button"
          className="icon-nav"
          aria-label="Close"
          title="Close (Esc)"
          onClick={props.onClose}
        >
          <Icon name="close" size={17} />
        </button>
      </header>

      {showList && (
        <SessionList
          sessions={sessions}
          current={current}
          busy={running !== null}
          onOpen={open}
          onNew={startNew}
          onRename={(id, name) =>
            change(sessions.map((x) => (x.id === id ? { ...x, title: name } : x)))
          }
          onDelete={(id) => {
            change(sessions.filter((x) => x.id !== id));
            if (id === current) {
              setTurns([]);
              setHistory([]);
              setCurrent(newId());
            }
          }}
        />
      )}

      <div className="ask-log" aria-live="polite" hidden={showList}>
        {provider && !provider.ready && (
          <div className="ask-setup">
            <p>
              <strong>{provider.summary}.</strong> {provider.problems.join(' ')}
            </p>
            <button
              type="button"
              className="button small"
              onClick={() => navigate({ page: 'settings' })}
            >
              Set up a model
            </button>
          </div>
        )}

        {turns.length === 0 ? (
          <div className="ask-empty">
            <p>
              Answers come from this workspace's map and code, with the repository and file behind
              each one.
              {editsAllowed
                ? ' It can propose file changes; nothing is written until you apply one.'
                : ' File changes are off in Workspace settings, so it describes changes instead of proposing them.'}
            </p>
            <p className="ask-empty-label">Try asking</p>
            <ul className="starters">
              {STARTERS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    className="starter"
                    disabled={provider?.ready === false}
                    onClick={() => void send(s)}
                  >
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
        hidden={showList}
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <div className="composer-box">
          <textarea
            id="ask-input"
            aria-label="Your question"
            ref={inputRef}
            rows={1}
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
            <button
              type="button"
              className="composer-send is-stop"
              aria-label="Stop"
              title="Stop"
              onClick={() => running.abort()}
            >
              <span className="stop-square" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              className="composer-send"
              aria-label="Send"
              title="Send"
              disabled={!draft.trim() || provider?.ready === false}
            >
              <Icon name="arrow" size={16} />
            </button>
          )}
        </div>
        <div className="composer-foot">
          <ModelPicker />
          <p className="composer-hint">Shift+Enter for a new line</p>
        </div>
      </form>
    </aside>
  );
}

/**
 * Switches the model the chat uses among the providers that are set up. The choice is saved, so
 * it stays for the next question and the next visit.
 */
function ModelPicker() {
  const client = useQueryClient();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const choose = useMutation({
    mutationFn: (provider: AssistantProviderId) => {
      const settings = info.data?.settings;
      if (!settings) throw new Error('Settings are still loading.');
      return api.saveAssistant({ ...settings, provider });
    },
    onSuccess: (data) => client.setQueryData(['assistant'], data),
  });
  if (!info.data) return null;
  const { providers, settings } = info.data;
  const ready = providers.filter((p) => p.ready || p.id === settings.provider);
  const label = (p: (typeof providers)[number]) =>
    `${p.label}, ${settings.models[p.id] || p.defaultModel || 'default model'}`;
  if (ready.length < 2) {
    const only = ready[0];
    return only ? (
      <span className="model-pick single" title="Set up more providers under AI and agents">
        {label(only)}
      </span>
    ) : null;
  }
  return (
    <label className="model-pick" title="Model for this chat">
      <span className="visually-hidden">Model</span>
      <select
        value={settings.provider}
        disabled={choose.isPending}
        onChange={(e) => choose.mutate(e.target.value as AssistantProviderId)}
      >
        {ready.map((p) => (
          <option key={p.id} value={p.id}>
            {label(p)}
            {p.ready ? '' : ' (not set up)'}
          </option>
        ))}
      </select>
    </label>
  );
}

/** This workspace's saved conversations: open, rename or delete one. */
function SessionList(props: {
  sessions: Session[];
  current: string;
  busy: boolean;
  onOpen(session: Session): void;
  onNew(): void;
  onRename(id: string, title: string): void;
  onDelete(id: string): void;
}) {
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const shown = props.sessions.filter((x) =>
    x.title.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <section id="ask-sessions" className="ask-sessions" aria-label="Conversations">
      {props.sessions.length > 5 && (
        <input
          type="search"
          className="ask-sessions-filter"
          aria-label="Find a conversation"
          placeholder="Find a conversation"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {props.sessions.length === 0 ? (
        <div className="ask-sessions-empty">
          <p>No saved conversations yet. Each one is kept here once it gets an answer.</p>
          <button type="button" className="button small" onClick={props.onNew}>
            Start a conversation
          </button>
        </div>
      ) : (
        <ul>
          {shown.map((x) => (
            <li key={x.id} className={x.id === props.current ? 'on' : ''}>
              {editing === x.id ? (
                <form
                  className="ask-session-rename"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = new FormData(e.currentTarget).get('title');
                    const name = typeof value === 'string' ? value.trim() : '';
                    if (name) props.onRename(x.id, name.slice(0, 120));
                    setEditing(null);
                  }}
                >
                  <input
                    name="title"
                    aria-label="Conversation name"
                    defaultValue={x.title}
                    // biome-ignore lint/a11y/noAutofocus: the user just asked to rename it
                    autoFocus
                    onBlur={(e) => e.currentTarget.form?.requestSubmit()}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setEditing(null);
                      }
                    }}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  className="ask-session-open"
                  disabled={props.busy}
                  aria-current={x.id === props.current}
                  onClick={() => props.onOpen(x)}
                >
                  <span className="ask-session-title">{x.title}</span>
                  <span className="muted">
                    {when(x.updated)} · {x.turns.filter((t) => t.role === 'user').length}{' '}
                    {x.turns.filter((t) => t.role === 'user').length === 1
                      ? 'question'
                      : 'questions'}
                  </span>
                </button>
              )}
              {confirm === x.id ? (
                <span className="ask-session-confirm">
                  <button
                    type="button"
                    className="button small danger"
                    onClick={() => {
                      props.onDelete(x.id);
                      setConfirm(null);
                    }}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="button small quiet"
                    onClick={() => setConfirm(null)}
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <span className="ask-session-actions">
                  <button
                    type="button"
                    className="icon-nav"
                    aria-label={`Rename ${x.title}`}
                    title="Rename"
                    onClick={() => setEditing(x.id)}
                  >
                    <Icon name="pencil" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-nav"
                    aria-label={`Delete ${x.title}`}
                    title="Delete"
                    disabled={props.busy && x.id === props.current}
                    onClick={() => setConfirm(x.id)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              )}
            </li>
          ))}
          {shown.length === 0 && <li className="muted">No conversation matches.</li>}
        </ul>
      )}
    </section>
  );
}

/** Copies an answer's text. */
function CopyAnswer(props: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="link-button answer-copy"
      onClick={() =>
        void navigator.clipboard.writeText(props.text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? 'Copied' : 'Copy answer'}
    </button>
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
  const answer = turn.items
    .flatMap((i) => (i.kind === 'text' ? [i.text] : []))
    .join('\n\n')
    .trim();
  return (
    <>
      {groups.map((group, n) =>
        Array.isArray(group) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
          <details key={n} className="lookups" open={turn.streaming}>
            <summary>
              {group.some((st) => st.state === 'running')
                ? describeStep(group.at(-1) as Step)
                : `Looked at ${group.length} ${group.length === 1 ? 'thing' : 'things'} in the map`}
            </summary>
            <ol className="route" aria-label="Lookups">
              {group.map((step) => (
                <li key={step.id} className={`stop ${step.state}`} title={step.preview}>
                  {describeStep(step)}
                  {step.state === 'failed' && <span className="stop-note"> did not work</span>}
                </li>
              ))}
            </ol>
          </details>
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
      {working && (
        <p className="thinking" role="status">
          <span className="dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          Looking through the map
        </p>
      )}
      {turn.error && <p className="form-error">{turn.error}</p>}
      {!turn.streaming && answer && <CopyAnswer text={answer} />}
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
    case 'memory_brief':
      return 'Read the workspace memory';
    case 'recall':
      return `Searched memory for “${s('query')}”`;
    case 'context_for':
      return `Checked memory about ${s('node')}`;
    case 'uncertain_links':
      return 'Listed links that need a check';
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
