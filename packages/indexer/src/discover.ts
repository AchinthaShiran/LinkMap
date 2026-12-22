import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { PackageJson, ProjectDetector } from '@linkmap/plugin-sdk';
import ignore, { type Ignore } from 'ignore';

/** Folders never worth indexing, whatever .gitignore says. */
export const ALWAYS_SKIPPED = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.gradle',
  '.idea',
  '.next',
  '.linkmap',
  // Python environments and caches
  '__pycache__',
  '.venv',
  'venv',
  '.tox',
  '.mypy_cache',
  '.pytest_cache',
  'site-packages',
];

export async function readPackageJson(rootPath: string): Promise<PackageJson | undefined> {
  try {
    return JSON.parse(await readFile(join(rootPath, 'package.json'), 'utf8')) as PackageJson;
  } catch {
    return undefined;
  }
}

export async function detectProjectTypes(
  rootPath: string,
  detectors: readonly ProjectDetector[],
): Promise<string[]> {
  const pkg = await readPackageJson(rootPath);
  const types = new Set<string>();
  if (pkg) types.add('node');
  for (const detector of detectors) {
    for (const type of detector.detect(rootPath, pkg)) types.add(type);
  }
  return [...types].sort();
}

/**
 * Lists files under the root, relative and with forward slashes, honouring
 * .gitignore files at every level.
 */
export async function walkProject(
  rootPath: string,
  accept: (path: string) => boolean,
): Promise<string[]> {
  const files: string[] = [];

  async function visit(dir: string, rules: { base: string; ig: Ignore }[]): Promise<void> {
    const local = await loadGitignore(dir);
    const active = local ? [...rules, { base: dir, ig: local }] : rules;
    const entries = await readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory() && ALWAYS_SKIPPED.includes(entry.name)) continue;
      const ignored = active.some(({ base, ig }) => {
        const rel = toPosix(relative(base, full));
        return ig.ignores(entry.isDirectory() ? `${rel}/` : rel);
      });
      if (ignored) continue;

      if (entry.isDirectory()) {
        await visit(full, active);
      } else if (entry.isFile()) {
        const rel = toPosix(relative(rootPath, full));
        if (accept(rel)) files.push(rel);
      }
    }
  }

  await visit(rootPath, []);
  return files.sort();
}

async function loadGitignore(dir: string): Promise<Ignore | undefined> {
  try {
    return ignore().add(await readFile(join(dir, '.gitignore'), 'utf8'));
  } catch {
    return undefined;
  }
}

export function toPosix(path: string): string {
  return path.split(sep).join('/');
}
