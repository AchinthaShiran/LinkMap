import type Anthropic from '@anthropic-ai/sdk';
import type { ChatMessage, ContentPart, ProviderId, StopReason, ToolSpec } from '../types.js';

/**
 * Conversion between the neutral types and the Anthropic Messages format. Used by every provider
 * that speaks that format (Anthropic API, Vertex AI, Ollama's compatible endpoint); none of them
 * depend on each other.
 */
export function toMessageParams(
  messages: readonly ChatMessage[],
  provider: ProviderId,
): Anthropic.MessageParam[] {
  return messages.map((m) => {
    if (m.role === 'assistant' && m.native?.provider === provider) {
      return { role: 'assistant', content: m.native.content as Anthropic.ContentBlockParam[] };
    }
    return { role: m.role, content: m.parts.map(toBlock) };
  });
}

function toBlock(part: ContentPart): Anthropic.ContentBlockParam {
  switch (part.type) {
    case 'text':
      return { type: 'text', text: part.text };
    case 'tool_call':
      return { type: 'tool_use', id: part.id, name: part.name, input: part.input };
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: part.callId,
        content: part.text,
        is_error: part.isError,
      };
  }
}

export function toTools(tools: readonly ToolSpec[], eagerInput: boolean): Anthropic.Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: { type: 'object', ...t.inputSchema } as Anthropic.Tool.InputSchema,
    ...(eagerInput ? { eager_input_streaming: true } : {}),
  }));
}

/** The neutral form of a finished assistant message, keeping the native content for replay. */
export function fromMessage(
  message: { content: readonly { type: string }[]; stop_reason: string | null },
  provider: ProviderId,
): { message: ChatMessage; stopReason: StopReason } {
  const parts: ContentPart[] = [];
  for (const block of message.content as Anthropic.ContentBlock[]) {
    if (block.type === 'text') parts.push({ type: 'text', text: block.text });
    else if (block.type === 'tool_use')
      parts.push({ type: 'tool_call', id: block.id, name: block.name, input: block.input });
  }
  const stop = message.stop_reason;
  const stopReason: StopReason =
    stop === 'end_turn' || stop === 'tool_use' || stop === 'max_tokens' || stop === 'refusal'
      ? stop
      : 'other';
  return {
    message: { role: 'assistant', parts, native: { provider, content: message.content } },
    stopReason,
  };
}
