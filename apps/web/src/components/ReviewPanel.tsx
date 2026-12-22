import type { GraphNode } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { title } from '../format';

export function ReviewPanel(props: { onSelect(node: GraphNode): void }) {
  const client = useQueryClient();
  const review = useQuery({ queryKey: ['review'], queryFn: api.review });
  const decide = useMutation({
    mutationFn: (v: { referenceId: string; targetNodeId: string | null }) =>
      api.decide(v.referenceId, v.targetNodeId),
    onSuccess: () => client.invalidateQueries(),
  });

  if (review.isPending) return <p className="muted">Loading…</p>;
  if (review.isError) return <p className="notice error">{review.error.message}</p>;

  return (
    <>
      <header>
        <h2>Links to check</h2>
        <p className="muted">
          Calls LinkMap could not match to an endpoint, or matched with low confidence. Your answers
          are kept when you scan again.
        </p>
      </header>
      {decide.isError && <p className="notice error">{decide.error.message}</p>}
      {review.data.length === 0 && (
        <p className="notice">Nothing to check. Every call is matched to an endpoint.</p>
      )}
      {review.data.map((item) => (
        <article key={item.referenceId} className="review-item">
          <span className="call">
            {item.method ?? 'Unknown method'} {item.url}
          </span>
          <span className="muted">
            {item.from ? (
              <button
                type="button"
                className="link-button"
                onClick={() => props.onSelect(item.from as GraphNode)}
              >
                <span className="station-name">{title(item.from)}</span>
              </button>
            ) : null}{' '}
            at <span className="code">{`${item.location.path}:${item.location.startLine}`}</span>
          </span>
          {item.status === 'unresolved' ? (
            <p className="muted">No endpoint in the workspace matches this call.</p>
          ) : (
            <p className="muted">{item.rationale}</p>
          )}
          {item.candidates.length > 0 && (
            <ul className="candidates">
              {item.candidates.map((c) => (
                <li key={c.targetNodeId}>
                  <span>
                    {c.node ? title(c.node) : c.targetNodeId}{' '}
                    <span className="muted">({Math.round(c.score * 100)}% match)</span>
                  </span>
                  <button
                    type="button"
                    className="button quiet"
                    disabled={decide.isPending}
                    onClick={() =>
                      decide.mutate({ referenceId: item.referenceId, targetNodeId: c.targetNodeId })
                    }
                  >
                    Link
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button
              type="button"
              className="button quiet"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ referenceId: item.referenceId, targetNodeId: null })}
            >
              {item.status === 'unresolved' ? 'Ignore this call' : 'None of these'}
            </button>
          </div>
        </article>
      ))}
    </>
  );
}
