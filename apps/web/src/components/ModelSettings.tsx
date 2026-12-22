import type {
  AssistantProviderId,
  AssistantProviderInfo,
  AssistantSettings as Settings,
} from '@linkmap/api-contract';
import { useState } from 'react';
import { ConsoleSignIn, Credentials } from './Credentials';

/**
 * The models LinkMap calls itself, one row per provider. A row opens to set its model and
 * connection; buttons choose which provider Ask and link checks use.
 */
export function ModelSettings(props: {
  providers: readonly AssistantProviderInfo[];
  draft: Settings;
  onChange(next: Settings): void;
}) {
  const { providers, draft } = props;
  const [open, setOpen] = useState<AssistantProviderId | null>(() =>
    providers.some((p) => p.id === draft.provider && !p.ready) ? draft.provider : null,
  );
  const ready = providers.filter((p) => p.ready).length;
  const modelOf = (p: AssistantProviderInfo) => draft.models[p.id] || p.defaultModel;

  return (
    <div className="models">
      <p className="models-count muted">
        {ready === 0
          ? 'None set up yet. Open a provider to add its key or sign in.'
          : `${ready} of ${providers.length} set up. Switch between them in the Ask chat.`}
      </p>
      <ul className="model-list">
        {providers.map((p) => {
          const isOpen = open === p.id;
          const inAsk = draft.provider === p.id;
          const inChecks = draft.linkCheck.provider === p.id;
          return (
            <li key={p.id} className={`model-row${isOpen ? ' open' : ''}`}>
              <button
                type="button"
                className="model-head"
                aria-expanded={isOpen}
                aria-controls={`model-${p.id}`}
                onClick={() => setOpen(isOpen ? null : p.id)}
              >
                <span className={`model-dot${p.ready ? ' ok' : ''}`} aria-hidden="true" />
                <span className="model-name">
                  <strong>{p.label}</strong>
                  <span className="muted">
                    {p.ready ? modelOf(p) || 'default model' : p.summary}
                  </span>
                </span>
                <span className="model-uses">
                  {inAsk && <span className="model-use">Ask</span>}
                  {inChecks && <span className="model-use">Link checks</span>}
                </span>
                <svg
                  className="model-caret"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                >
                  <path
                    d="M3 4.5 6 7.5 9 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
              </button>
              {isOpen && (
                <div className="model-body" id={`model-${p.id}`}>
                  {p.problems.length > 0 && (
                    <ul className="provider-problems">
                      {p.problems.map((problem) => (
                        <li key={problem}>{problem}</li>
                      ))}
                    </ul>
                  )}
                  <label className="field">
                    <span>Model</span>
                    <input
                      value={draft.models[p.id] ?? ''}
                      placeholder={p.defaultModel || 'for example qwen3-coder'}
                      onChange={(e) =>
                        props.onChange({
                          ...draft,
                          models: { ...draft.models, [p.id]: e.target.value },
                        })
                      }
                      spellCheck={false}
                    />
                    {p.defaultModel && (
                      <span className="muted field-hint">Leave empty for {p.defaultModel}.</span>
                    )}
                  </label>
                  {p.id === 'anthropic' && <ConsoleSignIn provider={p} />}
                  {p.env.length > 0 && <Credentials provider={p} />}
                  <p className="muted field-hint">
                    Saved keys stay in a private file on this computer and never reach the browser
                    again. An environment variable set before LinkMap starts takes precedence.
                  </p>
                  <div className="model-actions">
                    <button
                      type="button"
                      className="button small"
                      disabled={inAsk}
                      onClick={() => props.onChange({ ...draft, provider: p.id })}
                    >
                      {inAsk ? 'Used in Ask' : 'Use in Ask'}
                    </button>
                    <button
                      type="button"
                      className="button quiet small"
                      disabled={inChecks}
                      onClick={() =>
                        props.onChange({
                          ...draft,
                          linkCheck: { ...draft.linkCheck, provider: p.id, model: '' },
                        })
                      }
                    >
                      {inChecks ? 'Used for link checks' : 'Use for link checks'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
