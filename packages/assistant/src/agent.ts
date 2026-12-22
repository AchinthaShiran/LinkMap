import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { ChatMessage, ContentPart, ModelEvent, ModelProvider, ToolSpec } from './types.js';

export const MAX_TOOL_ROUNDS = 24;
const MAX_RESULT_CHARS = 60_000;

/** What the agent needs from a tool server. The MCP client adapter below is one implementation. */
export interface ToolHost {
  listTools(): Promise<ToolSpec[]>;
  callTool(name: string, input: unknown): Promise<{ text: string; isError: boolean }>;
}

export function mcpToolHost(client: Pick<Client, 'listTools' | 'callTool'>): ToolHost {
  return {
    async listTools() {
      const { tools } = await client.listTools();
      return tools.map((t) => ({
        name: t.name,
        description: t.description ?? t.title ?? t.name,
        inputSchema: t.inputSchema as Record<string, unknown>,
      }));
    },
    async callTool(name, input) {
      const result = await client.callTool({
        name,
        arguments: (input ?? {}) as Record<string, unknown>,
      });
      const blocks = (result.content ?? []) as { type: string; text?: string }[];
      const text = blocks
        .filter((b) => b.type === 'text')
        .map((b) => b.text ?? '')
        .join('\n');
      return { text, isError: result.isError === true };
    },
  };
}

export interface EditProposal {
  /** Tool call id, so the UI can tie the proposal to its step. */
  id: string;
  workspace?: string;
  repository: string;
  path: string;
  /** Absent when the proposal creates a file. */
  oldText?: string;
  newText: string;
}

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; id: string; isError: boolean; preview: string }
  | { type: 'proposal'; edit: EditProposal }
  | { type: 'notice'; text: string }
  | { type: 'done'; messages: ChatMessage[] }
  | { type: 'error'; message: string };

export interface AgentRun {
  provider: ModelProvider;
  tools: ToolHost;
  system: string;
  /** The conversation so far, ending with the user's new message. */
  messages: readonly ChatMessage[];
  signal?: AbortSignal;
  maxRounds?: number;
}

/**
 * Runs the model with tools until it answers. Yields events for the UI; the final `done` event
 * carries the full conversation to keep for the next question.
 */
export async function* runAgent(run: AgentRun): AsyncGenerator<AgentEvent> {
  const messages = [...run.messages];
  const maxRounds = run.maxRounds ?? MAX_TOOL_ROUNDS;
  let tools: ToolSpec[];
  try {
    tools = await run.tools.listTools();
  } catch (error) {
    yield { type: 'error', message: `Could not list LinkMap tools: ${errorText(error)}` };
    return;
  }

  for (let round = 0; ; round++) {
    let end: Extract<ModelEvent, { type: 'end' }> | undefined;
    try {
      for await (const event of run.provider.stream({
        system: run.system,
        messages,
        tools,
        signal: run.signal,
      })) {
        if (event.type === 'text') yield event;
        else end = event;
      }
    } catch (error) {
      if (run.signal?.aborted) {
        yield { type: 'notice', text: 'Stopped.' };
        yield { type: 'done', messages };
        return;
      }
      yield { type: 'error', message: errorText(error) };
      return;
    }
    if (!end) {
      yield { type: 'error', message: 'The model stream ended without a message.' };
      return;
    }
    messages.push(end.message);

    if (end.stopReason === 'refusal') {
      yield {
        type: 'notice',
        text: end.detail
          ? `The model declined: ${end.detail}`
          : 'The model declined to answer this.',
      };
      break;
    }
    if (end.stopReason === 'max_tokens') {
      yield { type: 'notice', text: 'The answer hit the length limit and was cut off.' };
      break;
    }
    const calls = end.message.parts.filter(
      (p): p is Extract<ContentPart, { type: 'tool_call' }> => p.type === 'tool_call',
    );
    if (end.stopReason !== 'tool_use' || calls.length === 0) break;
    if (round + 1 >= maxRounds) {
      // Close the open tool calls so the conversation stays valid for the next question.
      messages.push({
        role: 'user',
        parts: calls.map((c) => ({
          type: 'tool_result',
          callId: c.id,
          text: 'Not run: step limit reached.',
          isError: true,
        })),
      });
      yield {
        type: 'notice',
        text: `Stopped after ${maxRounds} tool steps. Ask again to continue.`,
      };
      break;
    }

    const results: ContentPart[] = [];
    for (const call of calls) {
      yield { type: 'tool', id: call.id, name: call.name, input: call.input };
      let outcome: { text: string; isError: boolean };
      try {
        outcome = await run.tools.callTool(call.name, call.input);
      } catch (error) {
        outcome = { text: errorText(error), isError: true };
      }
      const text =
        outcome.text.length > MAX_RESULT_CHARS
          ? `${outcome.text.slice(0, MAX_RESULT_CHARS)}\n[cut: result too long]`
          : outcome.text;
      yield {
        type: 'tool_result',
        id: call.id,
        isError: outcome.isError,
        preview: text.slice(0, 400),
      };
      const proposal = !outcome.isError ? toProposal(call) : undefined;
      if (proposal) yield { type: 'proposal', edit: proposal };
      results.push({ type: 'tool_result', callId: call.id, text, isError: outcome.isError });
    }
    messages.push({ role: 'user', parts: results });
  }
  yield { type: 'done', messages };
}

function toProposal(call: { id: string; name: string; input: unknown }): EditProposal | undefined {
  if (call.name !== 'edit_file' && call.name !== 'create_file') return undefined;
  const input = (call.input ?? {}) as Record<string, unknown>;
  const str = (key: string) =>
    typeof input[key] === 'string' ? (input[key] as string) : undefined;
  const repository = str('repository');
  const path = str('path');
  const newText = call.name === 'edit_file' ? str('new_text') : str('content');
  if (!repository || !path || newText === undefined) return undefined;
  const workspace = str('workspace');
  const oldText = call.name === 'edit_file' ? str('old_text') : undefined;
  return {
    id: call.id,
    repository,
    path,
    newText,
    ...(workspace ? { workspace } : {}),
    ...(oldText !== undefined ? { oldText } : {}),
  };
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
