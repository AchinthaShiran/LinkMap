// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceContext, workspaceApi } from '../src/api';
import { AskView } from '../src/components/AskView';

const provider = (id: string, label: string, ready: boolean) => ({
  id,
  label,
  ready,
  summary: ready ? 'ready' : 'no key',
  problems: [],
  defaultModel: `${id}-default`,
});

/** A server with two providers set up and one not; it records settings saves. */
function fakeServer() {
  const saved: { provider: string }[] = [];
  let settings = {
    provider: 'anthropic',
    models: {},
    allowEdits: [],
    memoryReadOnly: [],
    memoryQuiet: [],
    linkCheck: {
      provider: 'anthropic',
      model: '',
      allow: [],
      maxCallsPerRun: 1,
      maxTokensPerRun: 1,
      monthlyTokens: 1,
    },
  };
  const info = () => ({
    settings,
    providers: [
      provider('anthropic', 'Claude API', true),
      provider('ollama', 'Ollama', true),
      provider('vertex', 'Vertex AI', false),
    ],
    mcpUrl: 'http://127.0.0.1:4820/api/v1/mcp',
    mcpKey: null,
    cliPath: null,
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/assistant') && init.method === 'PUT') {
      settings = JSON.parse(String(init.body));
      saved.push(settings);
    }
    if (url.endsWith('/assistant')) {
      return new Response(JSON.stringify(info()), {
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  });
  return { saved };
}

function renderAsk(onClose = () => {}) {
  // jsdom does not lay out, so it has no scrolling.
  Element.prototype.scrollIntoView = () => {};
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WorkspaceContext.Provider
        value={{ id: 'w1', api: workspaceApi('w1'), key: (...p) => ['ws', 'w1', ...p] }}
      >
        <AskView open onClose={onClose} workspaceName="shop" />
      </WorkspaceContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Ask chat', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('switches between the models that are set up', async () => {
    const server = fakeServer();
    renderAsk();
    const picker = await screen.findByRole('combobox', { name: 'Model' });
    const options = [...picker.querySelectorAll('option')].map((o) => o.textContent);
    expect(options).toEqual(['Claude API, anthropic-default', 'Ollama, ollama-default']);
    fireEvent.change(picker, { target: { value: 'ollama' } });
    await waitFor(() => expect(server.saved.at(-1)?.provider).toBe('ollama'));
  });

  it('closes with Escape', async () => {
    fakeServer();
    const onClose = vi.fn();
    renderAsk(onClose);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('lists saved conversations, reopens one, and deletes one', async () => {
    fakeServer();
    localStorage.setItem(
      'linkmap.ask.w1',
      JSON.stringify([
        {
          id: 's1',
          title: 'Where do orders go?',
          updated: Date.now(),
          turns: [
            { role: 'user', text: 'Where do orders go?' },
            { role: 'assistant', items: [{ kind: 'text', text: 'To the API.' }], streaming: true },
          ],
          history: [],
        },
      ]),
    );
    renderAsk();
    fireEvent.click(screen.getByRole('button', { name: /Ask · shop/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Where do orders go\?.*1 question/ }),
    );
    expect(await screen.findByText('To the API.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Ask · shop/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Where do orders go?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(JSON.parse(localStorage.getItem('linkmap.ask.w1') ?? '[]')).toEqual([]);
    expect(screen.getByText(/No saved conversations yet/)).toBeTruthy();
    localStorage.clear();
  });
});
