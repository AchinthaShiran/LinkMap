import type { EnvVar } from './credentials.js';
import { ANTHROPIC_DEFAULT_MODEL, AnthropicProvider } from './providers/anthropic.js';
import { GEMINI_DEFAULT_MODEL, GeminiProvider } from './providers/gemini.js';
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
  /** Variables the provider reads; each can come from the environment or LinkMap settings. */
  env: EnvVar[];
  create(model: string, env: Env): ModelProvider;
}

/** A service-account key file; leave it unset to use the gcloud sign-in. */
const KEY_FILE: EnvVar = {
  name: 'GOOGLE_APPLICATION_CREDENTIALS',
  label: 'Service-account key file (optional)',
  secret: false,
};

/** The registry. Adding a provider means adding one module and one entry here. */
const registry = new Map<ProviderId, ProviderDescriptor>();

export function registerProvider(descriptor: ProviderDescriptor): void {
  registry.set(descriptor.id, descriptor);
}

registerProvider({
  id: 'anthropic',
  label: 'Claude API',
  defaultModel: ANTHROPIC_DEFAULT_MODEL,
  env: [{ name: 'ANTHROPIC_API_KEY', label: 'API key', secret: true }],
  create: (model, env) => new AnthropicProvider(model, env),
});
registerProvider({
  id: 'vertex',
  label: 'Vertex AI',
  defaultModel: VERTEX_DEFAULT_MODEL,
  env: [
    { name: 'ANTHROPIC_VERTEX_PROJECT_ID', label: 'Google Cloud project', secret: false },
    { name: 'CLOUD_ML_REGION', label: 'Region', secret: false },
    KEY_FILE,
  ],
  create: (model, env) => new VertexProvider(model, env),
});
registerProvider({
  id: 'gemini',
  label: 'Gemini (Vertex AI)',
  defaultModel: GEMINI_DEFAULT_MODEL,
  env: [
    { name: 'GOOGLE_CLOUD_PROJECT', label: 'Google Cloud project', secret: false },
    { name: 'GOOGLE_CLOUD_LOCATION', label: 'Location', secret: false },
    KEY_FILE,
  ],
  create: (model, env) => new GeminiProvider(model, env),
});
registerProvider({
  id: 'ollama',
  label: 'Ollama',
  defaultModel: '',
  env: [{ name: 'OLLAMA_HOST', label: 'Ollama address', secret: false }],
  create: (model, env) => new OllamaProvider(model, env),
});

export function providers(): ProviderDescriptor[] {
  return [...registry.values()];
}

/** Every variable any provider reads, once each. */
export function knownEnvVars(): EnvVar[] {
  const seen = new Map<string, EnvVar>();
  for (const p of registry.values()) for (const v of p.env) seen.set(v.name, v);
  return [...seen.values()];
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
