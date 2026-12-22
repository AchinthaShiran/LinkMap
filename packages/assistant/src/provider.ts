import { ANTHROPIC_DEFAULT_MODEL, AnthropicProvider } from './providers/anthropic.js';
import { OllamaProvider } from './providers/ollama.js';
import { VERTEX_DEFAULT_MODEL, VertexProvider } from './providers/vertex.js';
import type { Env, ModelProvider, ProviderId } from './types.js';

export interface ProviderChoice {
  provider: ProviderId;
  /** Empty means the provider's default. */
  model: string;
}

export interface ProviderDescriptor {
  id: ProviderId;
  label: string;
  defaultModel: string;
  /** Environment variables the provider reads, for the settings page. */
  env: string[];
  create(model: string, env: Env): ModelProvider;
}

/** The registry. Adding a provider means adding one module and one entry here. */
const registry = new Map<ProviderId, ProviderDescriptor>();

export function registerProvider(descriptor: ProviderDescriptor): void {
  registry.set(descriptor.id, descriptor);
}

registerProvider({
  id: 'anthropic',
  label: 'Claude API',
  defaultModel: ANTHROPIC_DEFAULT_MODEL,
  env: ['ANTHROPIC_API_KEY'],
  create: (model, env) => new AnthropicProvider(model, env),
});
registerProvider({
  id: 'vertex',
  label: 'Vertex AI',
  defaultModel: VERTEX_DEFAULT_MODEL,
  env: ['ANTHROPIC_VERTEX_PROJECT_ID', 'CLOUD_ML_REGION', 'GOOGLE_APPLICATION_CREDENTIALS'],
  create: (model, env) => new VertexProvider(model, env),
});
registerProvider({
  id: 'ollama',
  label: 'Ollama',
  defaultModel: '',
  env: ['OLLAMA_HOST'],
  create: (model, env) => new OllamaProvider(model, env),
});

export function providers(): ProviderDescriptor[] {
  return [...registry.values()];
}

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && registry.has(value as ProviderId);
}

/** The factory: the only place that knows which class backs which provider id. */
export function createProvider(choice: ProviderChoice, env: Env = process.env): ModelProvider {
  const descriptor = registry.get(choice.provider);
  if (!descriptor) throw new Error(`Unknown provider: ${choice.provider}`);
  return descriptor.create(choice.model.trim() || descriptor.defaultModel, env);
}
