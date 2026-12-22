import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isProviderId } from './provider.js';
import type { ProviderId } from './types.js';

/** Non-secret assistant choices. Credentials live in CredentialStore or the environment. */
export interface AssistantSettings {
  provider: ProviderId;
  models: Partial<Record<ProviderId, string>>;
  /** Workspace ids where the assistant may change files (each change still needs a click). */
  allowEdits: string[];
  /** Workspace ids where agents may read memory but not write it. */
  memoryReadOnly: string[];
  /** Workspace ids where agents are not reminded to save memory before a session ends. */
  memoryQuiet: string[];
  /** Workspace ids where scans skip doc comments and docstrings. */
  docsOff: string[];
  linkCheck: LinkCheckSettings;
}

/** AI checks of uncertain links: their own model, and limits on what they spend. */
export interface LinkCheckSettings {
  provider: ProviderId;
  /** Empty means the provider's default. */
  model: string;
  /** Workspace ids where checks may run (button, or suggestions from MCP agents). */
  allow: string[];
  maxCallsPerRun: number;
  maxTokensPerRun: number;
  monthlyTokens: number;
}

export const DEFAULT_LINK_CHECK: LinkCheckSettings = {
  provider: 'anthropic',
  model: '',
  allow: [],
  maxCallsPerRun: 25,
  maxTokensPerRun: 50_000,
  monthlyTokens: 500_000,
};

export const DEFAULT_SETTINGS: AssistantSettings = {
  provider: 'anthropic',
  models: {},
  allowEdits: [],
  memoryReadOnly: [],
  memoryQuiet: [],
  docsOff: [],
  linkCheck: DEFAULT_LINK_CHECK,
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

/**
 * Gemini was its own provider before it joined Vertex AI. A saved Gemini choice becomes Vertex AI
 * with the Gemini model, so it keeps answering the same way.
 */
function adoptGemini(input: Record<string, unknown>): void {
  const models = (input.models && typeof input.models === 'object' ? input.models : {}) as Record<
    string,
    unknown
  >;
  const geminiModel =
    typeof models.gemini === 'string' && models.gemini ? models.gemini : 'gemini-2.5-pro';
  const lc = input.linkCheck as Record<string, unknown> | undefined;
  if (input.provider === 'gemini') {
    input.provider = 'vertex';
    models.vertex = geminiModel;
  }
  if (lc && lc.provider === 'gemini') {
    lc.provider = 'vertex';
    if (!lc.model) lc.model = geminiModel;
  }
  delete models.gemini;
  input.models = models;
}

/** Keeps only known fields with valid values, so a hand-edited file can't smuggle anything in. */
export function normalize(raw: unknown): AssistantSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  adoptGemini(input);
  const provider = isProviderId(input.provider) ? input.provider : DEFAULT_SETTINGS.provider;
  const models: AssistantSettings['models'] = {};
  if (input.models && typeof input.models === 'object') {
    for (const [key, value] of Object.entries(input.models as Record<string, unknown>)) {
      if (isProviderId(key) && typeof value === 'string' && value.length <= 200)
        models[key] = value.trim();
    }
  }
  const lc = (
    input.linkCheck && typeof input.linkCheck === 'object' ? input.linkCheck : {}
  ) as Record<string, unknown>;
  const d = DEFAULT_LINK_CHECK;
  return {
    provider,
    models,
    allowEdits: ids(input.allowEdits),
    // `notesReadOnly` is the name before notes became memory.
    memoryReadOnly: ids(input.memoryReadOnly ?? input.notesReadOnly),
    memoryQuiet: ids(input.memoryQuiet),
    docsOff: ids(input.docsOff),
    linkCheck: {
      provider: isProviderId(lc.provider) ? lc.provider : d.provider,
      model: typeof lc.model === 'string' && lc.model.length <= 200 ? lc.model.trim() : '',
      allow: ids(lc.allow),
      maxCallsPerRun: bounded(lc.maxCallsPerRun, 1, 500, d.maxCallsPerRun),
      maxTokensPerRun: bounded(lc.maxTokensPerRun, 1_000, 5_000_000, d.maxTokensPerRun),
      monthlyTokens: bounded(lc.monthlyTokens, 1_000, 100_000_000, d.monthlyTokens),
    },
  };
}

function ids(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((v): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v))),
  ];
}

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}
