import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { api, whenSignedOut } from '../api';
import { Loading } from './Loading';
import { Wordmark } from './Sidebar';

/** Shows the sign-in page (or the create-account page on first run) until the owner signs in. */
export function AuthGate({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['auth'], queryFn: api.authStatus, staleTime: Infinity });
  useEffect(() => {
    whenSignedOut(() => void client.invalidateQueries({ queryKey: ['auth'] }));
  }, [client]);

  if (status.isPending) {
    return (
      <main className="signin">
        <Loading label="Opening LinkMap" />
      </main>
    );
  }
  if (status.isError || !status.data) {
    return (
      <main className="signin">
        <p className="form-error">
          LinkMap isn't answering. Check that `linkmap serve` is running.
        </p>
      </main>
    );
  }
  if (status.data.username) return <>{children}</>;
  return (
    <SignIn
      create={!status.data.setUp}
      minPassword={status.data.minPassword}
      onDone={() => {
        client.clear();
        void client.invalidateQueries({ queryKey: ['auth'] });
      }}
    />
  );
}

function SignIn(props: { create: boolean; minPassword: number; onDone(): void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (props.create && password !== confirm) {
      setError('The two passwords are different.');
      return;
    }
    setBusy(true);
    try {
      await (props.create ? api.setUp(username, password) : api.signIn(username, password));
      props.onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
      setPassword('');
      setConfirm('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="signin">
      <form className="signin-form" onSubmit={submit} aria-labelledby="signin-title">
        <div className="brand">
          <Wordmark />
          LinkMap
        </div>
        <h1 id="signin-title">{props.create ? 'Create your account' : 'Sign in'}</h1>
        {props.create && (
          <p className="muted">
            LinkMap can read the code in your repositories, so it asks for this password before
            showing anything. The account is stored on this computer only.
          </p>
        )}
        <label className="field">
          <span>Username</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            // biome-ignore lint/a11y/noAutofocus: the only thing to do on this page
            autoFocus
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete={props.create ? 'new-password' : 'current-password'}
            value={password}
            minLength={props.create ? props.minPassword : undefined}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {props.create && <span className="muted">At least {props.minPassword} characters.</span>}
        </label>
        {props.create && (
          <label className="field">
            <span>Password again</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'One moment…' : props.create ? 'Create account' : 'Sign in'}
        </button>
        {!props.create && (
          <p className="muted small">
            Forgot it? Stop LinkMap, delete account.json in your LinkMap folder (~/.linkmap), and
            start it again to create a new account. Your workspaces stay.
          </p>
        )}
      </form>
    </main>
  );
}
