import type {
  AssistantProviderId,
  AssistantProviderInfo,
  AssistantSettings as Settings,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { reviewRequest } from '../review-request';
import { Loading, Spinner } from './Loading';
import { McpGuide } from './McpGuide';

type Tab = 'claude-code' | 'model' | 'checks' | 'edits' | 'mcp';

const TABS: { id: Tab; label: string }[] = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'model', label: 'Model in LinkMap' },
  { id: 'checks', label: 'AI link checks' },
  { id: 'edits', label: 'File changes' },
  { id: 'mcp', label: 'How MCP works' },
];

/** The tab named in the address (#checks), so links can open a section directly. */
function initialTab(): Tab {
  const hash = location.hash.slice(1);
  return TABS.find((t) => t.id === hash)?.id ?? 'claude-code';
}

export function AssistantSettings() {
  const client = useQueryClient();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const [draft, setDraft] = useState<Settings | null>(null);
  const [track, setTrack] = useState<Tab>(initialTab);
  const save = useMutation({
    mutationFn: api.saveAssistant,
    onSuccess: (data) => {
      client.setQueryData(['assistant'], data);
      setDraft(data.settings);
    },
  });

  useEffect(() => {
    if (info.data && !draft) setDraft(info.data.settings);
  }, [info.data, draft]);

  if (info.isError) return <p className="form-error settings">{info.error.message}</p>;
  if (!info.data || !draft)
    return (
      <div className="page settings">
        <div className="page-inner">
          <Loading label="Loading AI settings" />
        </div>
      </div>
    );
  const { providers, mcpUrl, mcpKey, cliPath } = info.data;
  const chosen = providers.find((p) => p.id === draft.provider);
  const dirty = JSON.stringify(draft) !== JSON.stringify(info.data.settings);

  const setModel = (id: AssistantProviderId, model: string) =>
    setDraft({ ...draft, models: { ...draft.models, [id]: model } });
  const toggleEdits = (id: string, on: boolean) =>
    setDraft({
      ...draft,
      allowEdits: on ? [...draft.allowEdits, id] : draft.allowEdits.filter((w) => w !== id),
    });

  const check = draft.linkCheck;
  const setCheck = (patch: Partial<Settings['linkCheck']>) =>
    setDraft({ ...draft, linkCheck: { ...check, ...patch } });

  const command = cliPath ? `node "${cliPath}" mcp` : 'linkmap mcp';
  const desktop = JSON.stringify(
    {
      mcpServers: {
        linkmap: cliPath
          ? { command: 'node', args: [cliPath, 'mcp'] }
          : { command: 'linkmap', args: ['mcp'] },
      },
    },
    null,
    2,
  );

  const auth = `Bearer ${mcpKey ?? '<start LinkMap with linkmap serve to get a key>'}`;
  const httpConfig = JSON.stringify(
    { mcpServers: { linkmap: { type: 'http', url: mcpUrl, headers: { Authorization: auth } } } },
    null,
    2,
  );
  const claudeHttp = `claude mcp add --scope user --transport http linkmap ${mcpUrl} --header "Authorization: ${auth}"`;

  const ready = chosen?.ready ?? false;
  const saveBar = (
    <div className="settings-save">
      <button
        type="button"
        className="button"
        disabled={!dirty || save.isPending}
        onClick={() => save.mutate(draft)}
      >
        {save.isPending ? (
          <>
            <Spinner /> Saving…
          </>
        ) : (
          'Save settings'
        )}
      </button>
      {dirty && !save.isPending && <span className="muted">You have unsaved changes.</span>}
      {save.isSuccess && !dirty && <span className="muted">Saved.</span>}
      {save.error && <span className="form-error">{save.error.message}</span>}
    </div>
  );

  return (
    <div className="page settings">
      <div className="page-inner">
        <header className="page-head">
          <h1>AI and agents</h1>
          <p>
            LinkMap works without AI. Connect it to answer questions in Ask, check uncertain links,
            or let Claude Code work with your map.
          </p>
        </header>

        <div className="tabs settings-tabs" role="tablist" aria-label="Settings sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              className="tab"
              aria-selected={track === t.id}
              onClick={() => {
                setTrack(t.id);
                history.replaceState(null, '', `#${t.id}`);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {track === 'claude-code' ? (
          <section aria-label="Connect Claude Code">
            <ClaudeCodeSetup allowed={check.allow.length > 0} onAllow={() => setTrack('checks')} />
          </section>
        ) : track === 'mcp' ? (
          <section aria-labelledby="tab-mcp">
            <Snippet
              label="Any agent: add this to its MCP config (.mcp.json, Cursor, VS Code, Windsurf)"
              text={httpConfig}
              note={
                mcpKey
                  ? 'Start LinkMap first (linkmap serve). Agents then talk to this running server, so updates and settings apply without restarting the agent. The key only opens the MCP endpoint and stays the same across restarts; keep it private.'
                  : 'This key changes each time LinkMap starts. Start LinkMap with linkmap serve for a lasting one.'
              }
            />
            <Snippet label="Claude Code, from a terminal" text={claudeHttp} />
            <McpGuide />
            <details className="more-clients">
              <summary>Run LinkMap inside the agent instead (stdio)</summary>
              <Snippet label="Claude Code" text={`claude mcp add linkmap -- ${command}`} />
              <Snippet
                label="Other clients"
                text={desktop}
                note="The agent starts its own copy of LinkMap, which keeps the code it started with until the agent restarts."
              />
            </details>
          </section>
        ) : track === 'model' ? (
          <section aria-labelledby="provider-heading">
            <ol className="guide">
              <li className="guide-step" data-state={draft.provider ? 'done' : 'current'}>
                <span className="n">1</span>
                <h2 id="provider-heading">Choose a provider</h2>
                <div className="body">
                  <div className="providers" role="radiogroup" aria-labelledby="provider-heading">
                    {providers.map((p) => (
                      <label
                        key={p.id}
                        className={`provider ${draft.provider === p.id ? 'chosen' : ''}`}
                      >
                        <input
                          type="radio"
                          name="provider"
                          value={p.id}
                          checked={draft.provider === p.id}
                          onChange={() => setDraft({ ...draft, provider: p.id })}
                        />
                        <span className="provider-name">{p.label}</span>
                        <span className={`provider-state ${p.ready ? 'ready' : ''}`}>
                          {p.summary}
                        </span>
                        {p.problems.length > 0 && (
                          <ul className="provider-problems">
                            {p.problems.map((problem) => (
                              <li key={problem}>{problem}</li>
                            ))}
                          </ul>
                        )}
                      </label>
                    ))}
                  </div>
                  {chosen && (
                    <label className="field">
                      <span>Model for {chosen.label}</span>
                      <input
                        value={draft.models[chosen.id] ?? ''}
                        placeholder={chosen.defaultModel || 'for example qwen3-coder'}
                        onChange={(e) => setModel(chosen.id, e.target.value)}
                        spellCheck={false}
                      />
                      {chosen.defaultModel && (
                        <span className="muted">Leave empty for {chosen.defaultModel}.</span>
                      )}
                    </label>
                  )}
                  {chosen?.id === 'anthropic' && <ConsoleSignIn provider={chosen} />}
                  {chosen && <Credentials key={chosen.id} provider={chosen} />}
                </div>
              </li>
              <li className="guide-step" data-state={ready ? 'done' : 'current'}>
                <span className="n">2</span>
                <h2>Sign in or add a key</h2>
                <div className="body">
                  <p className="muted">
                    Saved keys stay in a private file on this computer. An environment variable set
                    before LinkMap starts always takes precedence.
                  </p>
                  {chosen?.id === 'anthropic' && <ConsoleSignIn provider={chosen} />}
                  {chosen && <Credentials key={chosen.id} provider={chosen} />}
                </div>
              </li>
              <li className="guide-step" data-state={ready ? 'done' : 'todo'}>
                <span className="n">3</span>
                <h2>Check the connection</h2>
                <div className="body">
                  <div className="status-line">
                    <span className={`status-dot ${ready ? 'ok' : 'warn'}`} />
                    {chosen
                      ? ready
                        ? `${chosen.label} is ready: ${chosen.summary}.`
                        : `${chosen.label} is not ready yet: ${chosen.summary}.`
                      : 'Choose a provider first.'}
                  </div>
                  {saveBar}
                </div>
              </li>
            </ol>
          </section>
        ) : track === 'checks' ? (
          <section aria-labelledby="checks-heading">
            <h2 id="checks-heading">AI link checks</h2>
            <p className="muted">
              Off by default. In the workspaces you allow, the review queue can ask a model to pick
              the endpoint for unmatched and ambiguous calls, and Claude Code can record its picks.
              Only those calls are sent, in small batches, within the limits below. Your own answer
              on a link always wins.
            </p>
            <div className="check-grid">
              <label className="field">
                <span>Provider</span>
                <select
                  value={check.provider}
                  onChange={(e) =>
                    setCheck({ provider: e.target.value as AssistantProviderId, model: '' })
                  }
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                      {p.ready ? '' : ' (not set up)'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Model</span>
                <input
                  value={check.model}
                  placeholder={
                    providers.find((p) => p.id === check.provider)?.defaultModel || 'model name'
                  }
                  onChange={(e) => setCheck({ model: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <NumberField
                label="Calls per check"
                value={check.maxCallsPerRun}
                onChange={(v) => setCheck({ maxCallsPerRun: v })}
              />
              <NumberField
                label="Tokens per check"
                value={check.maxTokensPerRun}
                onChange={(v) => setCheck({ maxTokensPerRun: v })}
              />
              <NumberField
                label="Tokens per month"
                value={check.monthlyTokens}
                onChange={(v) => setCheck({ monthlyTokens: v })}
              />
            </div>
            <ul className="edit-list">
              {(workspaces.data ?? [])
                .filter((w) => !w.missing)
                .map((w) => (
                  <li key={w.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={check.allow.includes(w.id)}
                        onChange={(e) =>
                          setCheck({
                            allow: e.target.checked
                              ? [...check.allow, w.id]
                              : check.allow.filter((id) => id !== w.id),
                          })
                        }
                      />
                      Allow AI checks in <strong>{w.name}</strong>
                    </label>
                  </li>
                ))}
            </ul>
            {saveBar}
          </section>
        ) : (
          <section aria-labelledby="edits-heading">
            <h2 id="edits-heading">File changes</h2>
            <p className="muted">
              Off by default. In Ask, each change is shown to you first and written only when you
              apply it. Agents connected over MCP write changes directly, in the workspaces you
              allow here.
            </p>
            <ul className="edit-list">
              {(workspaces.data ?? [])
                .filter((w) => !w.missing)
                .map((w) => (
                  <li key={w.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={draft.allowEdits.includes(w.id)}
                        onChange={(e) => toggleEdits(w.id, e.target.checked)}
                      />
                      Allow changes in <strong>{w.name}</strong>
                      <span className="muted"> ({w.projects.length} repositories)</span>
                    </label>
                  </li>
                ))}
            </ul>
            <p className="muted">
              Secrets such as <code>.env</code> files and keystores, and folders such as{' '}
              <code>.git</code> and <code>node_modules</code>, stay out of reach either way.
            </p>
            {saveBar}
          </section>
        )}
      </div>
    </div>
  );
}

/** Guided setup for Claude Code: connect, allow, then run the review command. */
function ClaudeCodeSetup(props: { allowed: boolean; onAllow(): void }) {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['claude-code'], queryFn: api.claudeCode });
  const connect = useMutation({
    mutationFn: api.connectClaudeCode,
    onSuccess: (data) => client.setQueryData(['claude-code'], data),
  });
  const [copied, setCopied] = useState(false);
  const s = status.data;
  const connected = s?.connected ?? false;
  return (
    <ol className="guide">
      <li className="guide-step" data-state={connected ? 'done' : 'current'}>
        <span className="n">1</span>
        <h2>Connect LinkMap to Claude Code</h2>
        <div className="body">
          {status.isPending ? (
            <div className="skeleton" style={{ height: '1.5rem', width: '18rem' }} />
          ) : !s?.installed ? (
            <p className="muted">
              Claude Code isn't installed on this computer, or isn't on the PATH LinkMap started
              with. Install it, restart LinkMap, then come back.
            </p>
          ) : connected ? (
            <div className="status-line">
              <span className="status-dot ok" />
              Connected. Claude Code starts LinkMap's tools when it needs them.
            </div>
          ) : (
            <>
              <p className="muted">
                Adds LinkMap as an MCP server for your user in Claude Code. Its work counts against
                your Claude plan, not an API key.
              </p>
              <div className="status-line">
                <button
                  type="button"
                  className="button"
                  disabled={connect.isPending || !s.canConnect}
                  onClick={() => connect.mutate()}
                >
                  {connect.isPending ? (
                    <>
                      <Spinner /> Connecting…
                    </>
                  ) : (
                    'Connect Claude Code'
                  )}
                </button>
                {!s.canConnect && (
                  <span className="muted">
                    Start LinkMap with the linkmap command to connect from here.
                  </span>
                )}
              </div>
            </>
          )}
          {connect.error && <p className="form-error">{connect.error.message}</p>}
        </div>
      </li>
      <li
        className="guide-step"
        data-state={props.allowed ? 'done' : connected ? 'current' : 'todo'}
      >
        <span className="n">2</span>
        <h2>Allow it to record link picks</h2>
        <div className="body">
          <span>
            {props.allowed
              ? 'At least one workspace allows AI link checks.'
              : 'Tick the workspaces Claude Code may record picks for, in the AI link checks tab.'}
          </span>
          {!props.allowed && (
            <div>
              <button type="button" className="button quiet small" onClick={props.onAllow}>
                Go to AI link checks
              </button>
            </div>
          )}
        </div>
      </li>
      <li className="guide-step" data-state={connected && props.allowed ? 'current' : 'todo'}>
        <span className="n">3</span>
        <h2>Ask your agent to review</h2>
        <div className="body">
          <span>
            Paste this request into the chat of any agent connected to LinkMap. It fetches the links
            waiting for a check and records a pick for each; the picks show up in the review queue
            as it works.
          </span>
          <blockquote className="request">{reviewRequest()}</blockquote>
          <div className="status-line">
            <button
              type="button"
              className="button quiet small"
              onClick={() =>
                void navigator.clipboard.writeText(reviewRequest()).then(() => setCopied(true))
              }
            >
              {copied ? 'Copied' : 'Copy request'}
            </button>
            <span className="muted">
              In the terminal you can also type <code>/mcp__linkmap__review_links</code>.
            </span>
          </div>
        </div>
      </li>
    </ol>
  );
}

function Credentials({ provider }: { provider: AssistantProviderInfo }) {
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (change: Record<string, string | null>) => api.saveCredentials(change),
    onSuccess: (data) => {
      client.setQueryData(['assistant'], data);
      setValues({});
    },
  });
  const edited = Object.entries(values).filter(([, v]) => v.trim() !== '');
  return (
    <form
      className="credentials"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(Object.fromEntries(edited));
      }}
    >
      <h3>Connection for {provider.label}</h3>
      {provider.env.map((v) => {
        const id = `cred-${v.name}`;
        const locked = v.source === 'environment';
        return (
          <div key={v.name} className="field">
            <label htmlFor={id}>{v.label}</label>
            <div className="field-row">
              <input
                id={id}
                type={v.secret ? 'password' : 'text'}
                autoComplete="off"
                spellCheck={false}
                disabled={locked}
                value={values[v.name] ?? ''}
                placeholder={
                  v.source === 'unset'
                    ? 'Not set'
                    : v.secret
                      ? `Saved, ends in ${v.preview?.slice(1) ?? ''}`
                      : (v.preview ?? '')
                }
                onChange={(e) => setValues({ ...values, [v.name]: e.target.value })}
              />
              {v.source === 'linkmap' && (
                <button
                  type="button"
                  className="button quiet"
                  disabled={save.isPending}
                  onClick={() => save.mutate({ [v.name]: null })}
                >
                  Remove
                </button>
              )}
            </div>
            <span className="muted">
              {locked ? 'Set by the environment variable ' : 'Environment variable '}
              <code>{v.name}</code>
              {locked ? ', which takes precedence.' : ''}
            </span>
          </div>
        );
      })}
      <div className="settings-save">
        <button type="submit" className="button" disabled={edited.length === 0 || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save connection'}
        </button>
        {save.error && <span className="form-error">{save.error.message}</span>}
      </div>
    </form>
  );
}

const SIGN_IN_WAIT_MS = 3 * 60 * 1000;

/** Starts `ant auth login` on this computer, then checks the provider until it is signed in. */
function ConsoleSignIn({ provider }: { provider: AssistantProviderInfo }) {
  const client = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const start = useMutation({ mutationFn: api.consoleLogin, onSuccess: () => setWaiting(true) });
  const signedIn = provider.summary.includes('Claude Console');

  useEffect(() => {
    if (!waiting) return;
    if (signedIn) {
      setWaiting(false);
      return;
    }
    const timer = setInterval(() => client.invalidateQueries({ queryKey: ['assistant'] }), 3000);
    const stop = setTimeout(() => setWaiting(false), SIGN_IN_WAIT_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [waiting, signedIn, client]);

  return (
    <div className="console-sign-in">
      <h3>Sign in with Claude Console</h3>
      <p className="muted">
        No API key needed. Your browser opens to sign in to your Claude Console account, and the
        usage is billed to that organization as API usage. A key set below or in the environment is
        used instead when present.
      </p>
      <div className="settings-save">
        <button
          type="button"
          className="button"
          disabled={start.isPending || waiting}
          onClick={() => start.mutate()}
        >
          {signedIn ? 'Sign in again' : 'Sign in with Claude Console'}
        </button>
        {waiting && <span className="muted">Finish signing in in your browser…</span>}
        {signedIn && !waiting && <span className="muted">{provider.summary}</span>}
        {start.error && <span className="form-error">{start.error.message}</span>}
      </div>
    </div>
  );
}

function Snippet(props: { label: string; text: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="snippet">
      <div className="snippet-head">
        <span>{props.label}</span>
        <button
          type="button"
          className="link-button"
          onClick={() =>
            void navigator.clipboard.writeText(props.text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>{props.text}</pre>
      {props.note && <p className="muted">{props.note}</p>}
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
      />
    </label>
  );
}
