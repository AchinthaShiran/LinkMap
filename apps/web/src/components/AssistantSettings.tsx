import type {
  AssistantProviderId,
  AssistantProviderInfo,
  AssistantSettings as Settings,
} from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';

export function AssistantSettings() {
  const client = useQueryClient();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const [draft, setDraft] = useState<Settings | null>(null);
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
  if (!info.data || !draft) return <p className="muted settings">Loading…</p>;
  const { providers, mcpUrl, cliPath } = info.data;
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

  return (
    <div className="settings">
      <h1>Assistant</h1>
      <p className="lede">
        Choose the model that answers in Ask, decide where it may change files, and connect your own
        agents to the same map.
      </p>

      <section aria-labelledby="provider-heading">
        <h2 id="provider-heading">Model provider</h2>
        <p className="muted">
          Enter keys below, or set them as environment variables before starting LinkMap. Saved keys
          stay in a private file on this computer, and an environment variable always takes
          precedence.
        </p>
        <div className="providers" role="radiogroup" aria-labelledby="provider-heading">
          {providers.map((p) => (
            <label key={p.id} className={`provider ${draft.provider === p.id ? 'chosen' : ''}`}>
              <input
                type="radio"
                name="provider"
                value={p.id}
                checked={draft.provider === p.id}
                onChange={() => setDraft({ ...draft, provider: p.id })}
              />
              <span className="provider-name">{p.label}</span>
              <span className={`provider-state ${p.ready ? 'ready' : ''}`}>{p.summary}</span>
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
      </section>

      <section aria-labelledby="edits-heading">
        <h2 id="edits-heading">File changes</h2>
        <p className="muted">
          Off by default. In Ask, each change is shown to you first and written only when you apply
          it. Agents connected over MCP write changes directly, in the workspaces you allow here.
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
      </section>

      <section aria-labelledby="checks-heading">
        <h2 id="checks-heading">AI link checks</h2>
        <p className="muted">
          Off by default. When a workspace is allowed, the review list gets a button that asks a
          model to pick the right endpoint for unresolved and ambiguous calls. Only those calls are
          sent, in small batches, and a check stops at the limits below. Your choice on a link
          always overrides the model's.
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
        <p className="muted">
          To use your Claude subscription instead, connect Claude Code below and ask it to review
          uncertain links. It reads them with <code>uncertain_links</code> and answers with{' '}
          <code>suggest_link</code>, in the workspaces allowed here, and nothing is billed to
          LinkMap.
        </p>
      </section>

      <div className="settings-save">
        <button
          type="button"
          className="button"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate(draft)}
        >
          {save.isPending ? 'Saving…' : 'Save settings'}
        </button>
        {save.isSuccess && !dirty && <span className="muted">Saved.</span>}
        {save.error && <span className="form-error">{save.error.message}</span>}
      </div>

      <section aria-labelledby="connect-heading">
        <h2 id="connect-heading">Connect other agents</h2>
        <p className="muted">
          LinkMap speaks MCP, so Claude Code, Claude Desktop and other MCP clients can use the same
          tools as Ask. Run inside a workspace folder, the command picks that workspace as the
          default.
        </p>
        <Snippet label="Claude Code" text={`claude mcp add linkmap -- ${command}`} />
        <Snippet label="Claude Desktop and other clients (stdio)" text={desktop} />
        <Snippet
          label="Over HTTP, while this LinkMap runs"
          text={`${mcpUrl}\nAuthorization: Bearer ${sessionStorage.getItem('linkmap.token') ?? ''}`}
          note="The key changes each time LinkMap starts, so prefer the command above for agents you keep."
        />
      </section>
    </div>
  );
}

/** The chosen provider's keys and connection values, saved to LinkMap's private file. */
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
