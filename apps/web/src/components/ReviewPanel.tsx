import type { GraphNode, ReviewItem } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '../api';
import { title } from '../format';
import { AiCheckBar, AiNote } from './AiCheckBar';
import { Loading } from './Loading';
import { SearchBox } from './SearchBox';

type Tab = 'unmatched' | 'unsure';

export function ReviewPanel(props: { onSelect(node: GraphNode): void }) {
  const ws = useWorkspace();
  const client = useQueryClient();
  const review = useQuery({ queryKey: ws.key('review'), queryFn: ws.api.review });
  const workspace = useQuery({ queryKey: ws.key('workspace'), queryFn: ws.api.workspace });
  const refresh = () => client.invalidateQueries({ queryKey: ws.key() });
  const decide = useMutation({
    mutationFn: (v: { referenceId: string; targetNodeId: string | null }) =>
      ws.api.decide(v.referenceId, v.targetNodeId),
    onSuccess: refresh,
  });
  const ignoreHost = useMutation({
    mutationFn: (v: { host: string; ignored: boolean }) => ws.api.setHostIgnored(v.host, v.ignored),
    onSuccess: refresh,
  });

  const items = review.data ?? [];
  const unmatched = items.filter((i) => i.status === 'unresolved');
  const unsure = items.filter((i) => i.status === 'inferred');
  const [tab, setTab] = useState<Tab>(
    unmatched.length === 0 && unsure.length > 0 ? 'unsure' : 'unmatched',
  );

  if (review.isPending) return <Loading label="Loading links to check" />;
  if (review.isError) return <p className="notice error">{review.error.message}</p>;

  const external = groupBy(
    unmatched.filter((i) => i.host),
    (i) => i.host as string,
  );
  const internal = unmatched.filter((i) => !i.host);
  const ignored = workspace.data?.ignoredHosts ?? [];
  const error = decide.error ?? ignoreHost.error;
  const busy = decide.isPending || ignoreHost.isPending;
  const link = (item: ReviewItem, node: GraphNode) =>
    decide.mutate({ referenceId: item.referenceId, targetNodeId: node.id });

  return (
    <>
      <header>
        <h2>Links to check</h2>
        <p className="muted">
          Calls LinkMap could not match, or matched without being sure. Your answers stay when you
          scan again.
        </p>
      </header>

      <AiCheckBar />

      <div className="tabs" role="tablist" aria-label="Kind of link">
        <TabButton tab="unmatched" current={tab} onSelect={setTab} count={unmatched.length}>
          Not matched
        </TabButton>
        <TabButton tab="unsure" current={tab} onSelect={setTab} count={unsure.length}>
          Unsure
        </TabButton>
      </div>

      {error && <p className="notice error">{error.message}</p>}

      <div role="tabpanel" aria-label={tab === 'unmatched' ? 'Not matched' : 'Unsure'}>
        {tab === 'unmatched' ? (
          unmatched.length === 0 ? (
            <p className="notice">Every call in this workspace reaches an endpoint.</p>
          ) : (
            <>
              {[...external].map(([host, calls]) => (
                <section key={host} className="review-group">
                  <h3>
                    Calls to {host} <span className="count">{calls.length}</span>
                  </h3>
                  <p className="muted">
                    This service is outside the workspace. Ignore it if you don't need it on the
                    map.
                  </p>
                  <ul className="review-calls">
                    {calls.map((item) => (
                      <li key={item.referenceId}>
                        <CallLine item={item} onSelect={props.onSelect} />
                        {item.ai && <AiNote ai={item.ai} />}
                      </li>
                    ))}
                  </ul>
                  <div className="actions">
                    <button
                      type="button"
                      className="button quiet"
                      disabled={busy}
                      onClick={() => ignoreHost.mutate({ host, ignored: true })}
                    >
                      Ignore calls to {host}
                    </button>
                  </div>
                </section>
              ))}
              {internal.length > 0 && (
                <section className="review-group">
                  {external.size > 0 && (
                    <h3>
                      Calls inside the workspace <span className="count">{internal.length}</span>
                    </h3>
                  )}
                  {internal.map((item) => (
                    <article key={item.referenceId} className="review-item">
                      <CallLine item={item} onSelect={props.onSelect} />
                      {item.suggestions.length > 0 ? (
                        <>
                          <p className="muted">No endpoint has this exact path. Closest ones:</p>
                          <Choices
                            options={item.suggestions.map((s) => ({
                              node: s.node,
                              score: s.score,
                            }))}
                            busy={busy}
                            onLink={(n) => link(item, n)}
                          />
                        </>
                      ) : (
                        <p className="muted">No endpoint in the workspace looks like this call.</p>
                      )}
                      <EndpointPicker onPick={(n) => link(item, n)} />
                      <div className="actions">
                        <button
                          type="button"
                          className="button quiet"
                          disabled={busy}
                          onClick={() =>
                            decide.mutate({ referenceId: item.referenceId, targetNodeId: null })
                          }
                        >
                          Ignore this call
                        </button>
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </>
          )
        ) : unsure.length === 0 ? (
          <p className="notice">LinkMap is sure about every link it found.</p>
        ) : (
          unsure.map((item) => (
            <article key={item.referenceId} className="review-item">
              <CallLine item={item} onSelect={props.onSelect} />
              {item.ai ? (
                <AiNote ai={item.ai} />
              ) : (
                item.rationale && <p className="muted">{item.rationale}</p>
              )}
              <Choices
                options={item.candidates.flatMap((c) =>
                  c.node ? [{ node: c.node, score: c.score }] : [],
                )}
                busy={busy}
                onLink={(n) => link(item, n)}
              />
              <EndpointPicker onPick={(n) => link(item, n)} />
              <div className="actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() =>
                    decide.mutate({ referenceId: item.referenceId, targetNodeId: null })
                  }
                >
                  None of these
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {ignored.length > 0 && (
        <section className="review-group ignored">
          <h3>Ignored services</h3>
          <ul className="ignored-hosts">
            {ignored.map((host) => (
              <li key={host}>
                <span className="code">{host}</span>
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => ignoreHost.mutate({ host, ignored: false })}
                >
                  Stop ignoring
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function TabButton(props: {
  tab: Tab;
  current: Tab;
  count: number;
  onSelect(tab: Tab): void;
  children: React.ReactNode;
}) {
  const selected = props.tab === props.current;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      className="tab"
      onClick={() => props.onSelect(props.tab)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          props.onSelect(props.tab === 'unmatched' ? 'unsure' : 'unmatched');
        }
      }}
    >
      {props.children}
      <span className={`count ${props.count > 0 ? 'attention' : ''}`}>{props.count}</span>
    </button>
  );
}

function CallLine(props: { item: ReviewItem; onSelect(node: GraphNode): void }) {
  const { item } = props;
  return (
    <div className="call-line">
      <span className="call">
        <span className="method">{item.method ?? 'Any method'}</span> {item.url}
      </span>
      <span className="muted">
        {item.from ? (
          <>
            from{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => props.onSelect(item.from as GraphNode)}
            >
              <span className="station-name">{title(item.from)}</span>
            </button>{' '}
          </>
        ) : null}
        in <span className="code">{`${item.location.path}:${item.location.startLine}`}</span>
      </span>
    </div>
  );
}

function Choices(props: {
  options: { node: GraphNode; score: number }[];
  busy: boolean;
  onLink(node: GraphNode): void;
}) {
  return (
    <ul className="candidates">
      {props.options.map((o) => (
        <li key={o.node.id}>
          <span>
            {title(o.node)} <span className="muted">{Math.round(o.score * 100)}% alike</span>
          </span>
          <button
            type="button"
            className="button quiet"
            disabled={props.busy}
            onClick={() => props.onLink(o.node)}
          >
            Link
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "It's a different endpoint": search all endpoints in the workspace. */
function EndpointPicker(props: { onPick(node: GraphNode): void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="link-button picker-toggle" onClick={() => setOpen(true)}>
        Choose a different endpoint
      </button>
    );
  }
  return (
    <div className="picker">
      <SearchBox
        kinds={['endpoint']}
        shortcut={false}
        label="Find the endpoint this call reaches"
        placeholder="Type part of the path, e.g. orders"
        onSelect={(n) => {
          setOpen(false);
          props.onPick(n);
        }}
      />
    </div>
  );
}

function groupBy<T>(list: T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of list) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
}
