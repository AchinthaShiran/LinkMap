import Anthropic from '@anthropic-ai/sdk';
import type { Env, ProviderStatus } from '../types.js';
import { AnthropicSdkProvider, type MessagesClient } from './anthropic-sdk-provider.js';

/**
 * A local model served by Ollama, through its Anthropic-compatible endpoint. Host from
 * OLLAMA_HOST (default http://localhost:11434). No effort, fallbacks or caching there.
 */
export class OllamaProvider extends AnthropicSdkProvider {
  readonly id = 'ollama' as const;
  readonly label = 'Ollama';
  protected override readonly supportsEffort = false;
  private sdk?: Anthropic;

  constructor(
    model: string,
    private readonly env: Env,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super(model);
  }

  host(): string {
    const raw = this.env.OLLAMA_HOST?.trim() || 'http://localhost:11434';
    const withScheme = /^https?:\/\//.test(raw) ? raw : `http://${raw}`;
    return withScheme.replace(/\/+$/, '');
  }

  async status(): Promise<ProviderStatus> {
    if (!this.model) {
      return {
        ready: false,
        summary: 'No Ollama model chosen',
        problems: ['Pick a model, for example qwen3-coder.'],
      };
    }
    try {
      const res = await this.fetchImpl(`${this.host()}/api/tags`, {
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { models?: { name: string }[] };
      const names = (body.models ?? []).map((m) => m.name);
      const found = names.some((n) => n === this.model || n.split(':')[0] === this.model);
      if (!found) {
        return {
          ready: false,
          summary: `Ollama is running at ${this.host()}`,
          problems: [`Model "${this.model}" is not pulled. Run: ollama pull ${this.model}`],
        };
      }
      return {
        ready: true,
        summary: `Ollama at ${this.host()}, model ${this.model}`,
        problems: [],
      };
    } catch {
      return {
        ready: false,
        summary: `Ollama is not reachable at ${this.host()}`,
        problems: ['Start Ollama, or set OLLAMA_HOST to where it runs.'],
      };
    }
  }

  protected client(): MessagesClient {
    this.sdk ??= new Anthropic({ baseURL: this.host(), apiKey: 'ollama' });
    return this.sdk;
  }

  /** Ollama rejects nothing here, but it ignores caching, so leave it out. */
  protected override open(params: Anthropic.MessageStreamParams, signal?: AbortSignal) {
    const { cache_control: _unused, ...rest } = params as Anthropic.MessageStreamParams & {
      cache_control?: unknown;
    };
    return super.open(rest as Anthropic.MessageStreamParams, signal);
  }
}
