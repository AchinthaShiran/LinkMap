import type { AssistantProviderId, AssistantSettings as Settings } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useState } from 'react';
import { api } from '../api';
import { AgentConnect } from './AgentConnect';
import { ClaudeCodeSetup } from './ClaudeCodeSetup';
import { Loading, Spinner } from './Loading';
import { ModelSettings } from './ModelSettings';
import { NumberField } from './SettingsFields';

type Tab = 'claude-code' | 'agents' | 'model' | 'checks';

const TABS: { id: Tab; label: string; group: string; aliases?: string[] }[] = [
  { id: 'claude-code', label: 'Claude Code', group: 'Agents that use LinkMap' },
  { id: 'agents', label: 'Other agents', group: 'Agents that use LinkMap', aliases: ['mcp'] },
  { id: 'model', label: 'Models', group: 'AI inside LinkMap' },
  { id: 'checks', label: 'AI link checks', group: 'AI inside LinkMap' },
];

const INTRO: Record<Tab, string> = {
  'claude-code':
    'Claude Code connects straight to LinkMap and calls its tools to read your map and memory, trace changes and review uncertain links. It runs on your Claude plan, so it needs no model or key here.',
  agents:
    'The same direct connection for Copilot, Cursor, Windsurf and any other agent that supports MCP. Each agent uses its own model.',
  model:
    "Models LinkMap calls itself: to answer in the Ask chat and to run AI link checks. Agents connected above use their own models and don't need one here. Set up several and switch between them in the chat.",
  checks:
    'The model and limits for AI checks of uncertain links. In the workspaces that allow checks, a model picks the endpoint for unmatched and ambiguous calls. Only those calls are sent, in small batches, within these limits. Your own answer on a link always wins.',
};

/** The section named in the address (#checks), so links can open one directly. */
function initialTab(): Tab {
  const hash = location.hash.slice(1);
  return TABS.find((t) => t.id === hash || t.aliases?.includes(hash))?.id ?? 'claude-code';
}

export function AssistantSettings() {
  const client = useQueryClient();
  const info = useQuery({ queryKey: ['assistant'], queryFn: api.assistant });
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const claude = useQuery({ queryKey: ['claude-code'], queryFn: api.claudeCode });
  const [draft, setDraft] = useState<Settings | null>(null);
  const [track, setTrack] = useState<Tab>(initialTab);
  const save = useMutation({
    mutationFn: api.saveAssistant,
    onSuccess: (data) => {
      client.setQueryData(['assistant'], data);
      void client.invalidateQueries({ queryKey: ['ws'] });
      setDraft(data.settings);
    },
  });

  useEffect(() => {
    if (info.data && !draft) setDraft(info.data.settings);
  }, [info.data, draft]);

  // "Saved." shows briefly, then the bar goes away.
  useEffect(() => {
    if (!save.isSuccess) return;
    const t = setTimeout(() => save.reset(), 2500);
    return () => clearTimeout(t);
  }, [save.isSuccess, save.reset]);

  const dirty =
    !!draft && !!info.data && JSON.stringify(draft) !== JSON.stringify(info.data.settings);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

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
  const live = (workspaces.data ?? []).filter((w) => !w.missing);

  const check = draft.linkCheck;
  const setCheck = (patch: Partial<Settings['linkCheck']>) =>
    setDraft({ ...draft, linkCheck: { ...check, ...patch } });

  const count = (ids: string[]) => ids.filter((id) => live.some((w) => w.id === id)).length;
  const status: Record<Tab, { text: string; ok?: boolean }> = {
    'claude-code': claude.data?.connected
      ? { text: 'Connected', ok: true }
      : { text: claude.isPending ? 'Checking…' : 'Not connected' },
    agents: { text: mcpKey ? 'Ready to connect' : 'Key changes on restart', ok: !!mcpKey },
    model: (() => {
      const set = providers.filter((p) => p.ready).length;
      return set
        ? { text: `${set} set up${chosen ? `, Ask uses ${chosen.label}` : ''}`, ok: true }
        : { text: 'None set up' };
    })(),
    checks: count(check.allow)
      ? { text: `On in ${count(check.allow)} of ${live.length}`, ok: true }
      : { text: 'Off' },
  };

  const select = (id: Tab) => {
    setTrack(id);
    history.replaceState(null, '', `#${id}`);
  };
  /** Up and down (or left and right) move between sections, as in any tab list. */
  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (!next) return;
    select(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };

  return (
    <div className="page settings">
      <div className="page-inner settings-inner">
        <header className="page-head">
          <h1>AI and agents</h1>
          <p>
            LinkMap works without AI. Connect agents to give them your map and memory, or a model to
            answer questions and check links.
          </p>
        </header>

        <div className="settings-layout">
          <div
            className="settings-nav"
            role="tablist"
            aria-label="Settings sections"
            aria-orientation="vertical"
          >
            {TABS.map((t, i) => (
              <Fragment key={t.id}>
                {t.group !== TABS[i - 1]?.group && (
                  <span className="settings-nav-group" aria-hidden="true">
                    {t.group}
                  </span>
                )}
                <button
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-controls="settings-panel"
                  aria-selected={track === t.id}
                  tabIndex={track === t.id ? 0 : -1}
                  onClick={() => select(t.id)}
                  onKeyDown={(e) => onTabKey(e, i)}
                >
                  <span className="settings-nav-label">{t.label}</span>
                  <span className={`settings-nav-status${status[t.id].ok ? ' ok' : ''}`}>
                    {status[t.id].text}
                  </span>
                </button>
              </Fragment>
            ))}
          </div>

          <div
            className="settings-panel"
            id="settings-panel"
            role="tabpanel"
            aria-labelledby={`tab-${track}`}
          >
            <p className="settings-intro">{INTRO[track]}</p>
            {track === 'claude-code' ? (
              <ClaudeCodeSetup allowed={check.allow.length > 0} />
            ) : track === 'agents' ? (
              <AgentConnect mcpUrl={mcpUrl} mcpKey={mcpKey} cliPath={cliPath} />
            ) : track === 'model' ? (
              <ModelSettings providers={providers} draft={draft} onChange={setDraft} />
            ) : (
              <section aria-labelledby="checks-heading">
                <h2 id="checks-heading" className="visually-hidden">
                  AI link checks
                </h2>
                <p className="muted">
                  Off by default. In the workspaces you allow, the review queue can ask a model to
                  pick the endpoint for unmatched and ambiguous calls, and Claude Code can record
                  its picks. Only those calls are sent, in small batches, within the limits below.
                  Your own answer on a link always wins.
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
                    hint="Most calls sent in one run"
                    value={check.maxCallsPerRun}
                    onChange={(v) => setCheck({ maxCallsPerRun: v })}
                  />
                  <NumberField
                    label="Tokens per check"
                    hint="A run stops when it reaches this"
                    value={check.maxTokensPerRun}
                    onChange={(v) => setCheck({ maxTokensPerRun: v })}
                  />
                  <NumberField
                    label="Tokens per month"
                    hint="Across all workspaces; checks pause after it"
                    value={check.monthlyTokens}
                    onChange={(v) => setCheck({ monthlyTokens: v })}
                  />
                </div>
                <p className="muted">
                  Turn checks on for a workspace in its Workspace settings.{' '}
                  {count(check.allow)
                    ? `They are on in ${count(check.allow)} of ${live.length}.`
                    : 'They are off everywhere.'}
                </p>
              </section>
            )}
          </div>
        </div>

        {(dirty || save.isPending || save.isError || save.isSuccess) && (
          <div className="settings-save" role="status">
            {save.isPending ? (
              <span>
                <Spinner /> Saving…
              </span>
            ) : save.error ? (
              <span className="form-error">{save.error.message}</span>
            ) : dirty ? (
              <span>You have unsaved changes.</span>
            ) : (
              <span className="muted">Saved.</span>
            )}
            {dirty && (
              <span className="settings-save-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={save.isPending}
                  onClick={() => {
                    setDraft(info.data.settings);
                    save.reset();
                  }}
                >
                  Discard
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={save.isPending}
                  onClick={() => save.mutate(draft)}
                >
                  Save changes
                </button>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
