import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { api } from '../api';

/** The owner account: who is signed in, password change and sign-out. */
export function AccountPage() {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ['auth'], queryFn: api.authStatus, staleTime: Infinity });
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      setMessage({ ok: false, text: 'The two new passwords are different.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api.changePassword(current, next);
      setMessage({ ok: true, text: 'Password changed. Other browsers are signed out.' });
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'That did not work.' });
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await api.signOut().catch(() => {});
    client.clear();
    void client.invalidateQueries({ queryKey: ['auth'] });
  };

  return (
    <div className="page account">
      <div className="page-inner">
        <h1>Account</h1>
        <p>
          Signed in as <strong>{status.data?.username}</strong>. A sign-in lasts 30 days on this
          browser, through LinkMap restarts.
        </p>
        <button type="button" className="button quiet" onClick={() => void signOut()}>
          Sign out
        </button>

        <form className="account-form" onSubmit={change} aria-labelledby="password-heading">
          <h2 id="password-heading">Change password</h2>
          <label className="field">
            <span>Current password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength={status.data?.minPassword}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              required
            />
            <span className="muted">At least {status.data?.minPassword ?? 10} characters.</span>
          </label>
          <label className="field">
            <span>New password again</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </label>
          {message && (
            <p className={message.ok ? 'form-ok' : 'form-error'} role="status">
              {message.text}
            </p>
          )}
          <button type="submit" className="button" disabled={busy}>
            {busy ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </div>
    </div>
  );
}
