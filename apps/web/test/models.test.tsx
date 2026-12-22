// @vitest-environment jsdom
import type { AssistantProviderInfo, AssistantSettings } from '@linkmap/api-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelSettings } from '../src/components/ModelSettings';

const provider = (id: string, label: string, ready: boolean): AssistantProviderInfo =>
  ({
    id,
    label,
    ready,
    summary: ready ? 'key saved' : 'no key',
    problems: [],
    defaultModel: `${id}-default`,
    env: [],
  }) as unknown as AssistantProviderInfo;

const draft = {
  provider: 'anthropic',
  models: {},
  allowEdits: [],
  memoryReadOnly: [],
  memoryQuiet: [],
  docsOff: [],
  linkCheck: {
    provider: 'anthropic',
    model: '',
    allow: [],
    maxCallsPerRun: 1,
    maxTokensPerRun: 1,
    monthlyTokens: 1,
  },
} as unknown as AssistantSettings;

describe('Models', () => {
  afterEach(cleanup);

  it('lists providers with their use, and sets the one Ask uses', () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ModelSettings
          providers={[
            provider('anthropic', 'Claude API', true),
            provider('ollama', 'Ollama', true),
          ]}
          draft={draft}
          onChange={onChange}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText('2 of 2 set up. Switch between them in the Ask chat.')).toBeTruthy();
    expect(screen.getByText('Ask')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ollama/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use in Ask' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ provider: 'ollama' }));
  });
});
