import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Env } from './types.js';

/** A variable a provider reads, as the settings page shows it. */
export interface EnvVar {
  name: string;
  label: string;
  /** Secrets are never sent back to the browser; only their last characters. */
  secret: boolean;
}

export type EnvSource = 'environment' | 'linkmap' | 'unset';

export interface EnvVarState extends EnvVar {
  source: EnvSource;
  /** Full value for non-secrets, "…abcd" for secrets, absent when unset. */
  preview?: string;
}

/**
 * Values entered in LinkMap's settings, in `secrets.json` beside the other settings. The file
 * is written owner-only. A variable set in the real environment always wins over this file.
 */
export class CredentialStore {
  readonly file: string;
  constructor(
    home: string,
    private readonly known: () => readonly EnvVar[],
  ) {
    this.file = join(home, 'secrets.json');
  }

  private read(): Record<string, string> {
    if (!existsSync(this.file)) return {};
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
      const names = new Set(this.known().map((v) => v.name));
      return Object.fromEntries(
        Object.entries(raw).filter(
          (e): e is [string, string] => names.has(e[0]) && typeof e[1] === 'string' && e[1] !== '',
        ),
      );
    } catch {
      return {};
    }
  }

  /** Sets or clears (null or empty) values. Unknown names are refused. */
  update(values: Readonly<Record<string, string | null>>): void {
    const names = new Set(this.known().map((v) => v.name));
    const next = this.read();
    for (const [name, value] of Object.entries(values)) {
      if (!names.has(name)) throw new Error(`Unknown setting: ${name}`);
      const clean = value?.trim() ?? '';
      if (clean.length > 8192 || /[\r\n]/.test(clean)) throw new Error(`Invalid value for ${name}`);
      if (clean) next[name] = clean;
      else delete next[name];
    }
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.file);
    try {
      chmodSync(this.file, 0o600);
    } catch {
      // Windows keeps the file private through the user profile's permissions.
    }
  }

  /** The environment the providers see: stored values, overridden by the real environment. */
  env(base: Env = process.env): Env {
    const merged: Record<string, string | undefined> = { ...this.read() };
    for (const [name, value] of Object.entries(base)) if (value) merged[name] = value;
    return merged;
  }

  describe(vars: readonly EnvVar[], base: Env = process.env): EnvVarState[] {
    const stored = this.read();
    return vars.map((v) => {
      const fromEnv = base[v.name];
      const value = fromEnv || stored[v.name];
      const source: EnvSource = fromEnv ? 'environment' : stored[v.name] ? 'linkmap' : 'unset';
      if (!value) return { ...v, source };
      return { ...v, source, preview: v.secret ? `…${value.slice(-4)}` : value };
    });
  }
}
