import type { AssistantProviderInfo } from '@linkmap/api-contract';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';

export function Credentials({ provider }: { provider: AssistantProviderInfo }) {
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

export const SIGN_IN_WAIT_MS = 3 * 60 * 1000;

/** Starts `ant auth login` on this computer, then checks the provider until it is signed in. */
export function ConsoleSignIn({ provider }: { provider: AssistantProviderInfo }) {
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
