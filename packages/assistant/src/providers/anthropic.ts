import Anthropic from '@anthropic-ai/sdk';
import { loadConfigWithSource, loadCredentials } from '@anthropic-ai/sdk/core/credentials';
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
    const signIn = await consoleSignIn();
    if (signIn) return { ready: true, summary: signIn, problems: [] };
    return {
      ready: false,
      summary: 'No Claude API key found',
      problems: [
        'Enter an API key below, or sign in with `ant auth login` (Claude Console, billed as API usage).',
      ],
    };
  }

  protected client(): MessagesClient {
    // Without a key or token, the SDK falls back to the `ant auth login` profile.
    this.sdk ??= new Anthropic({
      ...(this.env.ANTHROPIC_API_KEY ? { apiKey: this.env.ANTHROPIC_API_KEY } : {}),
      ...(this.env.ANTHROPIC_AUTH_TOKEN ? { authToken: this.env.ANTHROPIC_AUTH_TOKEN } : {}),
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
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      } as Anthropic.Beta.MessageCreateParamsStreaming,
      signal ? { signal } : undefined,
    ) as unknown as ReturnType<AnthropicSdkProvider['open']>;
  }
}

/** A Claude Console sign-in from `ant auth login`, described for the settings page. */
async function consoleSignIn(): Promise<string | undefined> {
  try {
    const loaded = await loadConfigWithSource();
    if (!loaded?.fromFile || loaded.config.authentication.type !== 'user_oauth') return undefined;
    const creds = await loadCredentials().catch(() => null);
    const who = creds?.organization_name ?? creds?.account_email;
    return who
      ? `Signed in with Claude Console (${who}). Billed as API usage.`
      : 'Signed in with Claude Console. Billed as API usage.';
  } catch {
    return undefined;
  }
}
