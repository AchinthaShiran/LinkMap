import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isProviderId } from './provider.js';
import type { ProviderId } from './types.js';

/** Non-secret assistant choices. Credentials never go here; they come from the environment. */
export interface AssistantSettings {
  provider: ProviderId;
  models: Partial<Record<ProviderId, string>>;
  /** Workspace ids where the assistant may change files (each change still needs a click). */
  allowEdits: string[];
}

export const DEFAULT_SETTINGS: AssistantSettings = {
  provider: 'anthropic',
  models: {},
  allowEdits: [],
};

export class SettingsStore {
  readonly file: string;
  constructor(home: string) {
    this.file = join(home, 'assistant.json');
  }

  read(): AssistantSettings {
    if (!existsSync(this.file)) return structuredClone(DEFAULT_SETTINGS);
    try {
      return normalize(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  write(next: unknown): AssistantSettings {
    const clean = normalize(next);
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(clean, null, 2)}\n`);
    renameSync(tmp, this.file);
    return clean;
  }

  model(settings: AssistantSettings = this.read()): string {
    return settings.models[settings.provider] ?? '';
  }
}

/** Keeps only known fields with valid values, so a hand-edited file can't smuggle anything in. */
export function normalize(raw: unknown): AssistantSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const provider = isProviderId(input.provider) ? input.provider : DEFAULT_SETTINGS.provider;
  const models: AssistantSettings['models'] = {};
  if (input.models && typeof input.models === 'object') {
    for (const [key, value] of Object.entries(input.models as Record<string, unknown>)) {
      if (isProviderId(key) && typeof value === 'string' && value.length <= 200)
        models[key] = value.trim();
    }
  }
  const allowEdits = Array.isArray(input.allowEdits)
    ? [
        ...new Set(
          input.allowEdits.filter(
            (v): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v),
          ),
        ),
      ]
    : [];
  return { provider, models, allowEdits };
}
