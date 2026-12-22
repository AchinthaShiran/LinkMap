import Anthropic from '@anthropic-ai/sdk';
import type { ModelEvent, ModelProvider, ModelTurn, ProviderId, ProviderStatus } from '../types.js';
import { fromMessage, toMessageParams, toTools } from './anthropic-format.js';

/** The part of a client both `Anthropic` and `AnthropicVertex` provide. */
export interface MessagesClient {
  messages: Pick<Anthropic['messages'], 'stream'>;
}

/**
 * Base for providers that call Claude through an Anthropic SDK client. Subclasses supply the
 * client and their status checks; the streaming is the same for all of them.
 */
export abstract class AnthropicSdkProvider implements ModelProvider {
  abstract readonly id: ProviderId;
  abstract readonly label: string;
  constructor(readonly model: string) {}

  abstract status(): Promise<ProviderStatus>;
  protected abstract client(): MessagesClient;

  /** Opens the stream. The Anthropic API provider overrides this to add refusal fallbacks. */
  protected open(params: Anthropic.MessageStreamParams, signal?: AbortSignal) {
    return this.client().messages.stream(params, signal ? { signal } : undefined);
  }

  async *stream(turn: ModelTurn): AsyncIterable<ModelEvent> {
    const stream = this.open(
      {
        model: this.model,
        max_tokens: 64000,
        system: turn.system,
        messages: toMessageParams(turn.messages, this.id),
        tools: toTools(turn.tools, true),
        cache_control: { type: 'ephemeral' },
      },
      turn.signal,
    );
    const queue: string[] = [];
    let wake: (() => void) | undefined;
    stream.on('text', (delta) => {
      queue.push(delta);
      wake?.();
    });
    const done = stream.finalMessage();
    let finished = false;
    done.then(
      () => {
        finished = true;
        wake?.();
      },
      () => {
        finished = true;
        wake?.();
      },
    );
    while (!finished || queue.length > 0) {
      if (queue.length === 0) await new Promise<void>((r) => (wake = r));
      wake = undefined;
      while (queue.length > 0) yield { type: 'text', text: queue.shift() as string };
    }
    const final = await done;
    const { message, stopReason } = fromMessage(final, this.id);
    const detail =
      final.stop_reason === 'refusal' ? (final.stop_details?.explanation ?? undefined) : undefined;
    yield { type: 'end', message, stopReason, ...(detail ? { detail } : {}) };
  }
}

export { Anthropic };
