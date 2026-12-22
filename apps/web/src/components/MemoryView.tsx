import {
  type GraphNode,
  NOTE_KIND_VALUES,
  type NoteDto,
  type NoteKindValue,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { useWorkspace } from '../api';
import { Markdown } from './Markdown';

const KIND_LABEL: Record<NoteKindValue, string> = {
  decision: 'Decision',
  convention: 'Convention',
  gotcha: 'Gotcha',
  summary: 'Summary',
  task: 'Task',
  fact: 'Fact',
};

/** What people and agents learned about this workspace, kept between sessions. */
export function MemoryView(props: { onOpenNode(node: GraphNode): void }) {
  const ws = useWorkspace();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<NoteKindValue | ''>('');
  const [forgotten, setForgotten] = useState(false);
  const [writing, setWriting] = useState(false);
  const linked = new URLSearchParams(window.location.search).get('note');
  /** The open entry; undefined until the user picks one, so a linked entry starts open. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const notes = useQuery({
    queryKey: ws.key('memory', query, kind, forgotten),
    queryFn: () => ws.api.memory({ q: query, kind, archived: forgotten }),
  });
  const refresh = () => client.invalidateQueries({ queryKey: ws.key('memory') });
  const agents = useMutation({
    mutationFn: (change: { agentsMayWrite?: boolean; remindAgents?: boolean }) =>
      ws.api.setMemorySettings(change),
    onSuccess: refresh,
  });

  useEffect(() => {
    if (linked && notes.data) document.getElementById(`note-${linked}`)?.scrollIntoView();
  }, [linked, notes.data]);

  const list = notes.data?.notes ?? [];
  return (
    <div className="page memory">
      <div className="page-inner">
        <header className="page-head">
          <h1>Memory</h1>
          <p>
            What you and your agents learned about this workspace: decisions, conventions, gotchas.
            Agents load it at the start of a session with <code>memory_brief</code>, look things up
            with <code>recall</code> and <code>context_for</code>, and save what they learn with{' '}
            <code>remember</code>.
          </p>
        </header>

        <div className="notes-agents">
          <label>
            <input
              type="checkbox"
              checked={notes.data?.agentsMayWrite ?? true}
              disabled={!notes.data || agents.isPending}
              onChange={(e) => agents.mutate({ agentsMayWrite: e.target.checked })}
            />
            Agents may save and change memory
          </label>
          <label>
            <input
              type="checkbox"
              checked={notes.data?.remindAgents ?? true}
              disabled={!notes.data || agents.isPending}
              onChange={(e) => agents.mutate({ remindAgents: e.target.checked })}
            />
            Remind agents to save what they learned before a session ends
          </label>
        </div>

        <div className="notes-bar">
          <input
            type="search"
            className="notes-search"
            placeholder="Search memory by words, names or code"
            aria-label="Search memory"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <select
            aria-label="Kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as NoteKindValue | '')}
          >
            <option value="">All kinds</option>
            {NOTE_KIND_VALUES.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <label className="notes-forgotten">
            <input
              type="checkbox"
              checked={forgotten}
              onChange={(e) => setForgotten(e.target.checked)}
            />
            Forgotten
          </label>
          <button type="button" className="button" onClick={() => setWriting(true)}>
            Remember something
          </button>
        </div>

        {writing && <NoteForm onDone={() => setWriting(false)} />}

        {notes.isPending ? (
          <div className="skeleton" style={{ height: '6rem' }} />
        ) : notes.isError ? (
          <div className="notice error">
            Memory didn't load: {notes.error.message}{' '}
            <button type="button" className="link-button" onClick={() => void notes.refetch()}>
              Try again
            </button>
          </div>
        ) : list.length === 0 ? (
          <p className="muted">
            {query || kind
              ? 'Nothing matches. Try fewer words or another kind.'
              : forgotten
                ? 'Nothing forgotten.'
                : 'Nothing saved yet. Add something here, or let your agent save what it learns with remember.'}
          </p>
        ) : (
          <ol className="note-list">
            {list.map((n) => (
              <NoteItem
                key={n.id}
                note={n}
                highlighted={n.id === linked}
                expanded={n.id === (openId === undefined ? linked : openId)}
                onToggle={() =>
                  setOpenId((now) => ((now === undefined ? linked : now) === n.id ? null : n.id))
                }
                onOpenNode={props.onOpenNode}
              />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** The body as one line of plain text, for the collapsed row. */
function summary(body: string): string {
  return body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]]|\(https?:[^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function NoteItem(props: {
  note: NoteDto;
  highlighted: boolean;
  expanded: boolean;
  onToggle(): void;
  onOpenNode(node: GraphNode): void;
}) {
  const { note } = props;
  const ws = useWorkspace();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const change = useMutation({
    mutationFn: (patch: Partial<NoteDto>) => ws.api.updateNote(note.id, patch),
    onSuccess: () => client.invalidateQueries({ queryKey: ws.key('memory') }),
  });
  const open = useMutation({
    mutationFn: (nodeId: string) => ws.api.node(nodeId),
    onSuccess: (detail) => props.onOpenNode(detail.node),
  });

  if (editing) {
    return (
      <li className="note">
        <NoteForm note={note} onDone={() => setEditing(false)} />
      </li>
    );
  }
  const short = summary(note.body);
  const when = new Date(note.updatedAt).toLocaleDateString();
  return (
    <li
      id={`note-${note.id}`}
      className={`note kind-${note.kind}${props.highlighted ? ' highlighted' : ''}${props.expanded ? ' open' : ''}`}
    >
      <button
        type="button"
        className="note-row"
        aria-expanded={props.expanded}
        aria-controls={`note-body-${note.id}`}
        onClick={props.onToggle}
      >
        <span className="note-kind">
          {KIND_LABEL[note.kind]}
          {note.pinned && <span className="note-pin">Pinned</span>}
        </span>
        <span className="note-summary">
          <span className="note-title">{note.title}</span>
          {!props.expanded && short && <span className="note-excerpt">{short}</span>}
        </span>
        <span className="note-when">
          {note.stale && (
            <span className="note-stale-dot" title={note.stale}>
              May be out of date
            </span>
          )}
          {when}
        </span>
      </button>
      {props.expanded && (
        <article className="note-main" id={`note-body-${note.id}`}>
          {note.body && <Markdown text={note.body} />}
          {note.stale && <p className="note-stale">{note.stale}</p>}
          {note.anchors.length > 0 && (
            <div className="note-anchors">
              <span className="muted">About</span>
              {note.anchors.map((a) => (
                <button
                  key={a.nodeId}
                  type="button"
                  className="link-button code"
                  onClick={() => open.mutate(a.nodeId)}
                >
                  {a.label ?? a.nodeId}
                </button>
              ))}
            </div>
          )}
          <footer className="note-foot">
            <span>
              {note.author === 'you' ? 'You' : note.author},{' '}
              {new Date(note.updatedAt).toLocaleString()}
            </span>
            {note.tags.map((t) => (
              <span key={t} className="note-tag">
                {t}
              </span>
            ))}
            {note.why && <span className="muted">matched {note.why.join(', ')}</span>}
            <span className="note-actions">
              {note.archived ? (
                <button
                  type="button"
                  className="button quiet small"
                  onClick={() => change.mutate({ archived: false })}
                >
                  Restore
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="button quiet small"
                    onClick={() => change.mutate({ pinned: !note.pinned })}
                  >
                    {note.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    className="button quiet small"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="button quiet small"
                    onClick={() => change.mutate({ archived: true })}
                  >
                    Forget
                  </button>
                </>
              )}
            </span>
          </footer>
          {change.isError && <p className="notice error">{change.error.message}</p>}
        </article>
      )}
    </li>
  );
}

function NoteForm(props: { note?: NoteDto; onDone(): void }) {
  const ws = useWorkspace();
  const client = useQueryClient();
  const [kind, setKind] = useState<NoteKindValue>(props.note?.kind ?? 'decision');
  const [title, setTitle] = useState(props.note?.title ?? '');
  const [body, setBody] = useState(props.note?.body ?? '');
  const [tags, setTags] = useState(props.note?.tags.join(', ') ?? '');
  const save = useMutation({
    mutationFn: () => {
      const fields = {
        kind,
        title,
        body,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      return props.note ? ws.api.updateNote(props.note.id, fields) : ws.api.addNote(fields);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ws.key('memory') });
      props.onDone();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form className="note-form" onSubmit={submit}>
      <div className="note-form-row">
        <label className="field">
          <span>Kind</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as NoteKindValue)}>
            {NOTE_KIND_VALUES.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow">
          <span>Title</span>
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        <span>Details</span>
        <textarea
          rows={5}
          maxLength={8000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Tags, separated by commas</span>
        <input value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>
      {save.isError && <p className="notice error">{save.error.message}</p>}
      <div className="note-form-actions">
        <button type="submit" className="button" disabled={save.isPending || !title.trim()}>
          {props.note ? 'Save changes' : 'Save'}
        </button>
        <button type="button" className="button quiet" onClick={props.onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
