// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../src/components/AuthGate';

/** A fake LinkMap server: no account until setup, then signed in. */
function fakeServer() {
  let account: string | null = null;
  let signedIn = false;
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, headers: (init.headers ?? {}) as Record<string, string> });
    const body = init.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith('/auth/status'))
      return json({
        setUp: account !== null,
        username: signedIn ? account : null,
        minPassword: 10,
      });
    if (url.endsWith('/auth/setup')) {
      account = body.username;
      signedIn = true;
      return json({ username: account });
    }
    if (url.endsWith('/auth/login')) {
      if (body.password !== 'right password') {
        return json(
          { error: 'wrong_password', message: 'That username and password do not match.' },
          401,
        );
      }
      signedIn = true;
      return json({ username: account });
    }
    return json({}, 404);
  });
  return {
    calls,
    withAccount() {
      account = 'ada';
    },
  };
}

const renderGate = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthGate>
        <p>The app</p>
      </AuthGate>
    </QueryClientProvider>,
  );

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('sign-in', () => {
  it('moves on to the app after creating the account', async () => {
    const server = fakeServer();
    renderGate();
    await screen.findByRole('heading', { name: 'Create your account' });
    type('Username', 'ada');
    type(/^Password(?! again)/, 'long enough 1');
    type('Password again', 'long enough 1');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByText('The app');
    const setup = server.calls.find((c) => c.url.endsWith('/auth/setup'));
    expect(setup?.headers['x-linkmap']).toBe('1');
  });

  it('shows the server message on a wrong password, then signs in', async () => {
    fakeServer().withAccount();
    renderGate();
    await screen.findByRole('heading', { name: 'Sign in' });
    type('Username', 'ada');
    type(/^Password(?! again)/, 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'That username and password do not match.',
    );
    type(/^Password(?! again)/, 'right password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('The app')).toBeTruthy());
  });

  it('never tells visitors how to reset the account', async () => {
    fakeServer().withAccount();
    renderGate();
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(document.body.textContent).not.toMatch(/account\.json|forgot/i);
  });
});
