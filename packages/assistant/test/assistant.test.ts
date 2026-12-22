import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type AgentEvent,
  type ChatMessage,
  createProvider,
  type ModelEvent,
  type ModelProvider,
  type ModelTurn,
  normalize,
  OllamaProvider,
  runAgent,
  SettingsStore,
  type ToolHost,
} from '../src/index.js';
import { fromMessage, toMessageParams } from '../src/providers/anthropic-format.js';

/** A provider that plays back scripted assistant turns. */
class ScriptedProvider implements ModelProvider {
  readonly id = 'anthropic' as const;
  readonly label = 'Scripted';
  readonly model = 'test';
  readonly turns: ModelTurn[] = [];
  constructor(private readonly script: ((turn: ModelTurn) => ModelEvent[])[]) {}
  async status() {
    return { ready: true, summary: 'ok', problems: [] };
  }
  async *stream(turn: ModelTurn): AsyncIterable<ModelEvent> {
    this.turns.push({ ...turn, messages: [...turn.messages] });
    const step = this.script[this.turns.length - 1];
    if (!step) throw new Error('script ran out');
    yield* step(turn);
  }
}

const say = (text: string): ModelEvent[] => [
  { type: 'text', text },
  {
    type: 'end',
    stopReason: 'end_turn',
    message: { role: 'assistant', parts: [{ type: 'text', text }] },
  },
];
const callTool = (id: string, name: string, input: unknown): ModelEvent[] => [
  {
    type: 'end',
    stopReason: 'tool_use',
    message: { role: 'assistant', parts: [{ type: 'tool_call', id, name, input }] },
  },
];

const tools = (
  handler: (name: string, input: unknown) => { text: string; isError: boolean },
): ToolHost => ({
  listTools: async () => [
    { name: 'search', description: 'Search the map', inputSchema: { properties: {} } },
  ],
  callTool: async (name, input) => handler(name, input),
});

const ask = (text: string): ChatMessage[] => [{ role: 'user', parts: [{ type: 'text', text }] }];

async function collect(run: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const e of run) out.push(e);
  return out;
}

describe('runAgent', () => {
  it('calls tools, feeds results back and finishes with the answer', async () => {
    const provider = new ScriptedProvider([
      () => callTool('t1', 'search', { query: 'orders' }),
      (turn) => {
        const last = turn.messages.at(-1);
        expect(last?.parts[0]).toEqual({
          type: 'tool_result',
          callId: 't1',
          text: 'GET /orders',
          isError: false,
        });
        return say('It is GET /orders.');
      },
    ]);
    const events = await collect(
      runAgent({
        provider,
        tools: tools(() => ({ text: 'GET /orders', isError: false })),
        system: 's',
        messages: ask('which?'),
      }),
    );
    expect(events.map((e) => e.type)).toEqual(['tool', 'tool_result', 'text', 'done']);
    const done = events.at(-1) as Extract<AgentEvent, { type: 'done' }>;
    expect(done.messages).toHaveLength(4);
  });

  it('turns edit tool calls into proposals, but not failed ones', async () => {
    const provider = new ScriptedProvider([
      () => [
        {
          type: 'end',
          stopReason: 'tool_use',
          message: {
            role: 'assistant',
            parts: [
              {
                type: 'tool_call',
                id: 'e1',
                name: 'edit_file',
                input: { repository: 'api', path: 'a.ts', old_text: 'x', new_text: 'y' },
              },
              {
                type: 'tool_call',
                id: 'e2',
                name: 'create_file',
                input: { repository: 'api', path: 'b.ts', content: 'z' },
              },
            ],
          },
        },
      ],
      () => say('Proposed.'),
    ]);
    const events = await collect(
      runAgent({
        provider,
        tools: tools((name) => ({
          text: name === 'create_file' ? 'exists' : 'Proposed',
          isError: name === 'create_file',
        })),
        system: 's',
        messages: ask('change it'),
      }),
    );
    const proposals = events.filter((e) => e.type === 'proposal');
    expect(proposals).toEqual([
      {
        type: 'proposal',
        edit: { id: 'e1', repository: 'api', path: 'a.ts', oldText: 'x', newText: 'y' },
      },
    ]);
  });

  it('does not run tools after a refusal, and stops at the step limit', async () => {
    const refusal = new ScriptedProvider([
      () => [{ type: 'end', stopReason: 'refusal', message: { role: 'assistant', parts: [] } }],
    ]);
    let ran = 0;
    const host = tools(() => {
      ran++;
      return { text: 'ok', isError: false };
    });
    const events = await collect(
      runAgent({ provider: refusal, tools: host, system: 's', messages: ask('x') }),
    );
    expect(events.some((e) => e.type === 'notice')).toBe(true);
    expect(ran).toBe(0);

    const looping = new ScriptedProvider(
      Array.from({ length: 5 }, (_, i) => () => callTool(`c${i}`, 'search', {})),
    );
    const limited = await collect(
      runAgent({ provider: looping, tools: host, system: 's', messages: ask('x'), maxRounds: 3 }),
    );
    expect(ran).toBe(2);
    const done = limited.at(-1) as Extract<AgentEvent, { type: 'done' }>;
    // The last tool call is closed with a result so the next question still works.
    expect(done.messages.at(-1)?.parts[0]).toMatchObject({
      type: 'tool_result',
      callId: 'c2',
      isError: true,
    });
  });

  it('reports a provider error', async () => {
    const provider = new ScriptedProvider([]);
    const events = await collect(
      runAgent({
        provider,
        tools: tools(() => ({ text: '', isError: false })),
        system: 's',
        messages: ask('x'),
      }),
    );
    expect(events.at(-1)).toEqual({ type: 'error', message: 'script ran out' });
  });
});

describe('providers', () => {
  it('builds each provider from the factory', () => {
    expect(createProvider({ provider: 'anthropic', model: '' }, {}).model).toBe('claude-opus-5-5');
    expect(createProvider({ provider: 'vertex', model: 'claude-sonnet-5-5' }, {}).id).toBe(
      'vertex',
    );
    expect(createProvider({ provider: 'ollama', model: 'qwen3' }, {}).label).toBe('Ollama');
  });

  it('reports missing credentials from the environment', async () => {
    expect((await createProvider({ provider: 'anthropic', model: '' }, {}).status()).ready).toBe(
      false,
    );
    expect(
      (
        await createProvider(
          { provider: 'anthropic', model: '' },
          { ANTHROPIC_API_KEY: 'k' },
        ).status()
      ).ready,
    ).toBe(true);
    const vertex = await createProvider(
      { provider: 'vertex', model: '' },
      { CLOUD_ML_REGION: 'global' },
    ).status();
    expect(vertex.problems).toHaveLength(1);
  });

  it('checks that the Ollama model is pulled', async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ models: [{ name: 'qwen3:8b' }] }))) as typeof fetch;
    expect(
      (await new OllamaProvider('qwen3', { OLLAMA_HOST: '127.0.0.1:11434' }, fake).status()).ready,
    ).toBe(true);
    expect((await new OllamaProvider('llama4', {}, fake).status()).ready).toBe(false);
    const down = (async () => {
      throw new Error('refused');
    }) as typeof fetch;
    expect((await new OllamaProvider('qwen3', {}, down).status()).summary).toContain(
      'not reachable',
    );
  });

  it('replays native content only to the provider that made it', () => {
    const native = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: 'hi' },
    ];
    const { message } = fromMessage({ content: native, stop_reason: 'end_turn' }, 'anthropic');
    expect(toMessageParams([message], 'anthropic')[0]?.content).toBe(native);
    expect(toMessageParams([message], 'ollama')[0]?.content).toEqual([
      { type: 'text', text: 'hi' },
    ]);
  });
});

describe('settings', () => {
  it('keeps only known, valid fields', () => {
    expect(
      normalize({
        provider: 'openai',
        apiKey: 'x',
        models: { ollama: 'qwen3', foo: 'bar' },
        allowEdits: ['w1', '../x', 'w1'],
      }),
    ).toMatchObject({
      provider: 'anthropic',
      models: { ollama: 'qwen3' },
      allowEdits: ['w1'],
    });
  });

  it('round-trips through the file and survives a broken file', () => {
    const home = mkdtempSync(join(tmpdir(), 'linkmap-assistant-'));
    const store = new SettingsStore(home);
    expect(store.read().provider).toBe('anthropic');
    store.write({ provider: 'ollama', models: { ollama: 'qwen3' }, allowEdits: [] });
    expect(store.model()).toBe('qwen3');
    writeFileSync(store.file, '{broken');
    expect(store.read().provider).toBe('anthropic');
  });
});
