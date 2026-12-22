import Anthropic from '@anthropic-ai/sdk';
import type { Env, ProviderStatus } from '../types.js';
import { AnthropicSdkProvider, type MessagesClient } from './anthropic-sdk-provider.js';

export const ANTHROPIC_DEFAULT_MODEL = 'claude-opus-5-5';

/** Claude through the Anthropic API. Credentials: ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN). */
export class AnthropicProvider extends AnthropicSdkProvider {
  readonly id = 'anthropic' as const;
  readonly label = 'Claude API';
  private sdk?: Anthropic;

  constructor(
    model: string,
    private readonly env: Env,
  ) {
    super(model || ANTHROPIC_DEFAULT_MODEL);
  }

  async status(): Promise<ProviderStatus> {
    const variable = this.env.ANTHROPIC_API_KEY
      ? 'ANTHROPIC_API_KEY'
      : this.env.ANTHROPIC_AUTH_TOKEN
        ? 'ANTHROPIC_AUTH_TOKEN'
        : undefined;
    if (variable) return { ready: true, summary: `Key found in ${variable}`, problems: [] };
    return {
      ready: false,
      summary: 'No Claude API key found',
      problems: ['Set ANTHROPIC_API_KEY in the environment that starts LinkMap, then restart it.'],
    };
  }

  protected client(): MessagesClient {
    this.sdk ??= new Anthropic({
      apiKey: this.env.ANTHROPIC_API_KEY ?? null,
      authToken: this.env.ANTHROPIC_AUTH_TOKEN ?? null,
    });
    return this.sdk;
  }

  /** Adds server-side refusal fallbacks, which only the Anthropic API offers. */
  protected override open(params: Anthropic.MessageStreamParams, signal?: AbortSignal) {
    this.client();
    const sdk = this.sdk as Anthropic;
    return sdk.beta.messages.stream(
      {
        ...(params as unknown as Anthropic.Beta.MessageCreateParamsStreaming),
        output_config: { effort: 'high' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      } as Anthropic.Beta.MessageCreateParamsStreaming,
      signal ? { signal } : undefined,
    ) as unknown as ReturnType<AnthropicSdkProvider['open']>;
  }
}
