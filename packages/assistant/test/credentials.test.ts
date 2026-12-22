import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CredentialStore, createProvider, knownEnvVars } from '../src/index.js';
import { toContents } from '../src/providers/gemini.js';

describe('credential store', () => {
  const store = () =>
    new CredentialStore(mkdtempSync(join(tmpdir(), 'linkmap-cred-')), knownEnvVars);

  it('saves known values, masks secrets, and lets the environment win', () => {
    const s = store();
    s.update({ ANTHROPIC_API_KEY: 'sk-ant-secret-1234', ANTHROPIC_VERTEX_PROJECT_ID: 'proj-a' });
    const vars = s.describe(knownEnvVars(), { ANTHROPIC_VERTEX_PROJECT_ID: 'proj-env' });
    expect(vars.find((v) => v.name === 'ANTHROPIC_API_KEY')).toMatchObject({
      source: 'linkmap',
      preview: '…1234',
    });
    expect(vars.find((v) => v.name === 'ANTHROPIC_VERTEX_PROJECT_ID')).toMatchObject({
      source: 'environment',
      preview: 'proj-env',
    });
    expect(vars.find((v) => v.name === 'OLLAMA_HOST')).toEqual(
      expect.objectContaining({ source: 'unset' }),
    );
    expect(s.env({ ANTHROPIC_VERTEX_PROJECT_ID: 'proj-env' }).ANTHROPIC_API_KEY).toBe(
      'sk-ant-secret-1234',
    );
    expect(s.env({ ANTHROPIC_VERTEX_PROJECT_ID: 'proj-env' }).ANTHROPIC_VERTEX_PROJECT_ID).toBe(
      'proj-env',
    );
  });

  it('clears values and refuses unknown names and multi-line values', () => {
    const s = store();
    s.update({ OLLAMA_HOST: 'localhost:11434' });
    s.update({ OLLAMA_HOST: null });
    expect(JSON.parse(readFileSync(s.file, 'utf8'))).toEqual({});
    expect(() => s.update({ PATH: 'x' })).toThrow('Unknown setting');
    expect(() => s.update({ ANTHROPIC_API_KEY: 'a\nb' })).toThrow('Invalid value');
    if (process.platform !== 'win32') expect(statSync(s.file).mode & 0o077).toBe(0);
  });

  it('feeds saved values to the providers', async () => {
    const s = store();
    expect(
      (await createProvider({ provider: 'vertex', model: 'gemini-2.5-pro' }, s.env({})).status())
        .ready,
    ).toBe(false);
    s.update({ ANTHROPIC_VERTEX_PROJECT_ID: 'p', CLOUD_ML_REGION: 'global' });
    const gemini = createProvider({ provider: 'vertex', model: 'gemini-2.5-pro' }, s.env({}));
    expect(gemini.model).toBe('gemini-2.5-pro');
    expect((await gemini.status()).ready).toBe(true);
  });
});

describe('gemini messages', () => {
  it('maps tool calls and results, and replays native parts', () => {
    const contents = toContents([
      { role: 'user', parts: [{ type: 'text', text: 'hi' }] },
      {
        role: 'assistant',
        parts: [{ type: 'tool_call', id: 'c1', name: 'search', input: { query: 'x' } }],
      },
      {
        role: 'user',
        parts: [{ type: 'tool_result', callId: 'c1', text: 'nothing', isError: true }],
      },
      {
        role: 'assistant',
        parts: [{ type: 'text', text: 'ok' }],
        native: { provider: 'gemini', content: [{ text: 'ok', thoughtSignature: 'sig' }] },
      },
    ]);
    expect(contents[1]).toEqual({
      role: 'model',
      parts: [{ functionCall: { id: 'c1', name: 'search', args: { query: 'x' } } }],
    });
    expect(contents[2]?.parts?.[0]).toEqual({
      functionResponse: { id: 'c1', name: 'search', response: { error: 'nothing' } },
    });
    expect(contents[3]?.parts?.[0]).toEqual({ text: 'ok', thoughtSignature: 'sig' });
  });
});
