import type { GraphNode, Project, ReviewItem } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../api';
import { title } from '../format';
import { type ReviewMix, reviewRequest } from '../review-request';
import { AiCheckBar } from './AiCheckBar';
import { Icon } from './Icon';
import { RepoTag } from './RepoTag';
import { SearchBox } from './SearchBox';

interface Option {
  node: GraphNode;
  score: number;
}

/** Calls inside the workspace first, then calls to outside services. */
function order(items: ReviewItem[]): ReviewItem[] {
  const rank = (i: ReviewItem) => (i.host ? 2 : i.status === 'inferred' ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b));
}

function optionsFor(item: ReviewItem): Option[] {
  const list =
    item.status === 'inferred'
      ? item.candidates.flatMap((c) => (c.node ? [{ node: c.node, score: c.score }] : []))
      : item.suggestions.map((s) => ({ node: s.node, score: s.score }));
  const seen = new Set<string>();
  return list.filter((o) => !seen.has(o.node.id) && seen.add(o.node.id));
}

/**
 * One link at a time: the call, its code, the endpoints it could reach, and the AI's pick.
 * Keys: 1-9 pick, C confirm, R reject, A accept the AI pick, J and K move.
 */
export function ReviewQueue(props: {
  projects: readonly Project[];
  workspaceName: string;
  onOpenNode(node: GraphNode): void;
}) {
  const { projects } = props;
  const ws = useWorkspace();
  const client = useQueryClient();
  const review = useQuery({ queryKey: ws.key('review'), queryFn: ws.api.review });
  const items = order(review.data ?? []);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  for (const i of items) seen.current.add(i.referenceId);

  const index = Math.max(
    0,
    items.findIndex((i) => i.referenceId === currentId),
  );
  const item = items[index];
  const options = item ? optionsFor(item) : [];
  const aiNode = item?.ai?.choice ? options.find((o) => o.node.id === item.ai?.choice) : undefined;

  const refresh = () => client.invalidateQueries({ queryKey: ws.key() });
  const decide = useMutation({
    mutationFn: (v: { referenceId: string; targetNodeId: string | null }) =>
      ws.api.decide(v.referenceId, v.targetNodeId),
    onSuccess: refresh,
  });
  const ignoreHost = useMutation({
    mutationFn: (host: string) => ws.api.setHostIgnored(host, true),
    onSuccess: refresh,
  });

  // Moving on keeps the position: the next item slides into the same place.
  const settle = (targetNodeId: string | null) => {
    if (!item) return;
    const next = items[index + 1] ?? items[index - 1];
    decide.mutate(
      { referenceId: item.referenceId, targetNodeId },
      { onSuccess: () => setCurrentId(next?.referenceId ?? null) },
    );
  };
  const move = (step: number) => {
    const next = items[Math.min(items.length - 1, Math.max(0, index + step))];
    if (next) setCurrentId(next.referenceId);
  };

  // A new item starts with the AI pick, or the best match, highlighted.
  const itemId = item?.referenceId;
  const defaultPick = aiNode?.node.id ?? options[0]?.node.id ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the item changes
  useEffect(() => setPicked(defaultPick), [itemId]);

  const busy = decide.isPending || ignoreHost.isPending;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [role="dialog"]') || e.ctrlKey || e.metaKey)
        return;
      if (!item || busy) return;
      const key = e.key.toLowerCase();
      if (key === 'j') move(1);
      else if (key === 'k') move(-1);
      else if (key === 'c' && picked) settle(picked);
      else if (key === 'r') settle(null);
      else if (key === 'a' && aiNode) settle(aiNode.node.id);
      else if (/^[1-9]$/.test(key)) {
        const option = options[Number(key) - 1];
        if (option) setPicked(option.node.id);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const total = Math.max(seen.current.size, items.length);
  const done = total - items.length;

  return (
    <div className="queue">
      <div className="queue-head">
        <div className="queue-progress">
          <span>
            <strong>{items.length === 0 ? 'All links checked' : `${items.length} to check`}</strong>
            {done > 0 && <span className="muted">, {done} settled this session</span>}
          </span>
          <div
            className="bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-label="Links settled"
          >
            <span style={{ width: `${total === 0 ? 100 : (done / total) * 100}%` }} />
          </div>
        </div>
        <ClaudeCodeHandoff
          workspaceName={props.workspaceName}
          mix={{
            likely: items.filter((i) => !i.host && i.status === 'inferred').length,
            unmatched: items.filter((i) => !i.host && i.status !== 'inferred').length,
            outside: items.filter((i) => i.host).length,
            hosts: [...new Set(items.flatMap((i) => (i.host ? [i.host] : [])))],
          }}
        />
      </div>

      {review.isPending ? (
        <div className="queue-item">
          <div className="skeleton" style={{ height: '2rem', width: '60%' }} />
          <div className="skeleton" style={{ height: '8rem' }} />
        </div>
      ) : review.isError ? (
        <div className="state">
          <h1>The review list didn't load</h1>
          <p>{review.error.message}</p>
          <button type="button" className="button" onClick={() => void review.refetch()}>
            Try again
          </button>
        </div>
      ) : !item ? (
        <div className="queue-done">
          <h2>Nothing left to check</h2>
          <p className="muted">
            Every call in this workspace reaches an endpoint, or you settled it. Your answers stay
            when you scan again.
          </p>
        </div>
      ) : (
        <div className="queue-body">
          <ul className="queue-list" aria-label="Links to check">
            {items.map((i) => (
              <li key={i.referenceId}>
                <button
                  type="button"
                  aria-current={i.referenceId === item.referenceId ? 'true' : undefined}
                  onClick={() => setCurrentId(i.referenceId)}
                >
                  <span className="url">
                    {i.method ?? 'ANY'} {i.url}
                  </span>
                  <span className="where">
                    <RepoTag id={i.location.projectId} projects={projects} />
                    {i.host
                      ? `Outside service: ${i.host}`
                      : i.status === 'inferred'
                        ? 'Likely match, needs a check'
                        : 'No match yet'}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <article className="queue-item" aria-label="Link being checked">
            <AiCheckBar />

            <header className="call-head">
              <span>
                <span className={`confidence`} data-level={item.status}>
                  {item.status === 'inferred' ? 'Likely' : 'Not matched'}
                </span>
              </span>
              <h1 className="call-url">
                <span className="method-tag">{item.method ?? 'ANY'}</span>
                {item.url}
              </h1>
              <span className="muted call-from">
                <RepoTag id={item.location.projectId} projects={projects} />
                {item.from && (
                  <>
                    Called from{' '}
                    <button
                      type="button"
                      className="link-button accent"
                      onClick={() => props.onOpenNode(item.from as GraphNode)}
                    >
                      {title(item.from)}
                    </button>{' '}
                  </>
                )}
                in{' '}
                <span className="code">{`${item.location.path}:${item.location.startLine}`}</span>
              </span>
            </header>

            {item.snippet && <pre className="code-block">{item.snippet}</pre>}

            {item.ai && (
              <div className="ai-pick">
                <span>
                  <strong>
                    {item.ai.by === 'mcp-agent' ? 'Agent' : 'AI'} pick:{' '}
                    {aiNode ? title(aiNode.node) : 'none of these'}
                  </strong>{' '}
                  <span className="muted">
                    ({item.ai.confidence} confidence, {item.ai.model})
                  </span>
                </span>
                <span>{item.ai.reason}</span>
              </div>
            )}

            {item.host && (
              <div className="notice">
                This call goes to <span className="code">{item.host}</span>, a service outside the
                workspace.{' '}
                <button
                  type="button"
                  className="link-button accent"
                  disabled={busy}
                  onClick={() => ignoreHost.mutate(item.host as string)}
                >
                  Ignore every call to {item.host}
                </button>
              </div>
            )}

            {options.length > 0 ? (
              <section aria-labelledby="choices-heading">
                <h2 id="choices-heading" className="muted" style={{ fontSize: 'var(--t-small)' }}>
                  {item.status === 'inferred'
                    ? 'Which endpoint does this call reach?'
                    : 'No endpoint has this exact path. The closest ones:'}
                </h2>
                <ul className="choice-list">
                  {options.map((o, n) => (
                    <li key={o.node.id}>
                      <label className={`choice ${picked === o.node.id ? 'picked' : ''}`}>
                        <span>
                          <input
                            type="radio"
                            name="choice"
                            className="visually-hidden"
                            checked={picked === o.node.id}
                            onChange={() => setPicked(o.node.id)}
                          />
                          <span className="name">{title(o.node)}</span>
                          <br />
                          <RepoTag id={o.node.projectId} projects={projects} />
                          <span className="why">
                            {Math.round(o.score * 100)}% alike
                            {o.node.id === aiNode?.node.id ? ', the AI pick' : ''}
                          </span>
                        </span>
                        {n < 9 && <kbd>{n + 1}</kbd>}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              !item.host && (
                <p className="muted">No endpoint in the workspace looks like this call.</p>
              )
            )}

            <OtherEndpoint onPick={(n) => settle(n.id)} />

            {decide.error && <p className="notice error">{decide.error.message}</p>}

            <div className="decide-bar">
              {options.length > 0 && (
                <button
                  type="button"
                  className="button ok"
                  disabled={busy || !picked}
                  onClick={() => settle(picked)}
                >
                  <Icon name="check" size={14} />
                  Link to this endpoint
                </button>
              )}
              <button
                type="button"
                className="button quiet"
                disabled={busy}
                onClick={() => settle(null)}
              >
                {options.length > 0 ? 'None of these' : 'Ignore this call'}
              </button>
              <button
                type="button"
                className="button quiet"
                disabled={index >= items.length - 1}
                onClick={() => move(1)}
              >
                Skip
              </button>
              <span className="keys" aria-hidden="true">
                {options.length > 0 && (
                  <span>
                    <kbd>C</kbd> link
                  </span>
                )}
                <span>
                  <kbd>R</kbd> none
                </span>
                {aiNode && (
                  <span>
                    <kbd>A</kbd> accept AI
                  </span>
                )}
                <span>
                  <kbd>J</kbd> <kbd>K</kbd> move
                </span>
              </span>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

function OtherEndpoint(props: { onPick(node: GraphNode): void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="link-button picker-toggle" onClick={() => setOpen(true)}>
        It reaches a different endpoint
      </button>
    );
  }
  return (
    <div className="picker">
      <SearchBox
        kinds={['endpoint']}
        shortcut={false}
        label="Find the endpoint this call reaches"
        placeholder="Type part of the path, for example orders"
        onSelect={(n) => {
          setOpen(false);
          props.onPick(n);
        }}
      />
    </div>
  );
}

/** Copies the Claude Code slash command that reviews these links with the user's own plan. */
function ClaudeCodeHandoff({ workspaceName, mix }: { workspaceName: string; mix: ReviewMix }) {
  const [copied, setCopied] = useState(false);
  const command = reviewRequest(workspaceName, mix);
  return (
    <button
      type="button"
      className="button quiet small"
      title="Copies a request for your coding agent (Claude Code, Cursor, Copilot or any MCP client). Paste it into its chat after connecting LinkMap in AI and agents."
      onClick={() =>
        void navigator.clipboard.writeText(command).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        })
      }
    >
      <Icon name="sparkle" size={14} />
      {copied ? 'Copied. Paste it into your agent' : 'Review with an agent'}
    </button>
  );
}
