import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { Project } from '@linkmap/domain';

export const MAX_READ_BYTES = 256 * 1024;

/** Folders and files agents may never read or write, whatever the settings say. */
const BLOCKED_SEGMENTS = new Set(['.git', '.linkmap', 'node_modules', '.gradle', '.venv', 'venv']);
const SECRET_FILE =
  /^(\.env(\..*)?|.*\.(pem|key|p12|pfx|jks|keystore)|id_(rsa|ed25519|ecdsa)(\.pub)?|keystore\.properties|local\.properties|credentials(\.json)?|\.npmrc|\.pypirc|secrets?\.(json|ya?ml|toml))$/i;

export class FileAccessError extends Error {}

/** Finds a repository by name or id. */
export function findProject(projects: readonly Project[], repository: string): Project {
  const wanted = repository.trim().toLowerCase();
  const project = projects.find((p) => p.id === repository || p.name.toLowerCase() === wanted);
  if (!project) {
    throw new FileAccessError(
      `No repository "${repository}". Repositories here: ${projects.map((p) => p.name).join(', ') || 'none'}.`,
    );
  }
  return project;
}

/**
 * Resolves a repository-relative path and checks it stays inside the repository (after
 * following symlinks) and avoids version-control, LinkMap and secret files.
 */
export function resolveInProject(
  project: Project,
  path: string,
): { absolute: string; relative: string } {
  if (!path.trim()) throw new FileAccessError('Give a path inside the repository.');
  const root = realpathSync(project.rootPath);
  const target = resolve(root, path);
  const rel = relative(root, target);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new FileAccessError(`"${path}" is outside the repository ${project.name}.`);
  }
  // Follow symlinks on the part that exists, so a link cannot point outside the root.
  let existing = target;
  while (!existsSync(existing)) existing = dirname(existing);
  const real = realpathSync(existing);
  const realRel = relative(root, real);
  if (realRel.startsWith('..') || isAbsolute(realRel)) {
    throw new FileAccessError(`"${path}" leads outside the repository ${project.name}.`);
  }
  const segments = rel.split(sep);
  if (segments.some((s) => BLOCKED_SEGMENTS.has(s))) {
    throw new FileAccessError(`"${path}" is in a folder agents may not open.`);
  }
  if (SECRET_FILE.test(basename(target))) {
    throw new FileAccessError(`"${path}" may hold secrets, so agents may not open it.`);
  }
  return { absolute: target, relative: segments.join('/') };
}

/** File text with 1-based line numbers, optionally a line range. */
export function readProjectFile(
  project: Project,
  path: string,
  range: { start?: number; end?: number } = {},
): string {
  const { absolute, relative: rel } = resolveInProject(project, path);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    throw new FileAccessError(`No file "${rel}" in ${project.name}.`);
  }
  if (statSync(absolute).size > MAX_READ_BYTES) {
    if (range.start === undefined) {
      throw new FileAccessError(
        `"${rel}" is larger than ${MAX_READ_BYTES / 1024} KB. Ask for a line range (start_line, end_line).`,
      );
    }
  }
  const lines = readFileSync(absolute, 'utf8').split(/\r?\n/);
  const start = Math.max(1, range.start ?? 1);
  const end = Math.min(lines.length, range.end ?? lines.length, start + 1999);
  const width = String(end).length;
  const body = lines
    .slice(start - 1, end)
    .map((line, i) => `${String(start + i).padStart(width)}  ${line}`)
    .join('\n');
  const more = end < lines.length ? `\n[lines ${end + 1}-${lines.length} not shown]` : '';
  return `${project.name}/${rel} (lines ${start}-${end} of ${lines.length})\n${body}${more}`;
}

export interface EditRequest {
  repository: string;
  path: string;
  /** Exact text to replace; must occur exactly once. Omit to create a new file. */
  oldText?: string;
  newText: string;
}

/** Checks an edit without writing it. Returns the resolved path and the new file content. */
export function prepareEdit(
  projects: readonly Project[],
  edit: EditRequest,
): { project: Project; absolute: string; relative: string; before: string | null; after: string } {
  const project = findProject(projects, edit.repository);
  const { absolute, relative: rel } = resolveInProject(project, edit.path);
  const exists = existsSync(absolute);
  if (edit.oldText === undefined) {
    if (exists) throw new FileAccessError(`"${rel}" already exists. Use old_text to change it.`);
    return { project, absolute, relative: rel, before: null, after: edit.newText };
  }
  if (!exists) throw new FileAccessError(`No file "${rel}" in ${project.name}.`);
  const before = readFileSync(absolute, 'utf8');
  const first = before.indexOf(edit.oldText);
  if (edit.oldText === '' || first === -1) {
    throw new FileAccessError(
      `old_text was not found in "${rel}". Read the file again and copy it exactly.`,
    );
  }
  if (before.indexOf(edit.oldText, first + 1) !== -1) {
    throw new FileAccessError(
      `old_text occurs more than once in "${rel}". Include more surrounding lines.`,
    );
  }
  const after = before.slice(0, first) + edit.newText + before.slice(first + edit.oldText.length);
  return { project, absolute, relative: rel, before, after };
}

/** Writes a prepared edit. */
export async function applyEdit(projects: readonly Project[], edit: EditRequest): Promise<string> {
  const prepared = prepareEdit(projects, edit);
  await mkdir(dirname(prepared.absolute), { recursive: true });
  writeFileSync(prepared.absolute, prepared.after);
  return `${prepared.before === null ? 'Created' : 'Edited'} ${prepared.project.name}/${prepared.relative}.`;
}
