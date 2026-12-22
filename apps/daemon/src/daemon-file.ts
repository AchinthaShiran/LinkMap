import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * While a LinkMap server runs, its address and session key sit in `daemon.json` (owner-only),
 * so `linkmap mcp` can hand agents links that open the web app. Removed when it stops.
 */
interface DaemonFile {
  url: string;
  token: string;
  pid: number;
}

const fileIn = (home: string) => join(home, 'daemon.json');

export function writeDaemonFile(home: string, info: Omit<DaemonFile, 'pid'>): void {
  const file = fileIn(home);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...info, pid: process.pid }), { mode: 0o600 });
  renameSync(tmp, file);
  try {
    chmodSync(file, 0o600);
  } catch {
    // Windows keeps the file to the user's profile anyway.
  }
}

export function removeDaemonFile(home: string): void {
  try {
    const current = JSON.parse(readFileSync(fileIn(home), 'utf8')) as DaemonFile;
    // Only remove our own: another server may have started since.
    if (current.pid === process.pid) rmSync(fileIn(home), { force: true });
  } catch {
    // Already gone.
  }
}

/** The running server, if any: a stale file from a crashed server is ignored. */
export function readDaemonFile(home: string): DaemonFile | undefined {
  try {
    const info = JSON.parse(readFileSync(fileIn(home), 'utf8')) as DaemonFile;
    process.kill(info.pid, 0); // throws when that process is gone
    return info;
  } catch {
    return undefined;
  }
}

/** `http://127.0.0.1:4820/w/<id>?focus=…#token=…`, or undefined when nothing runs. */
export function webUrlFor(home: string, workspaceId: string, query = ''): string | undefined {
  const info = readDaemonFile(home);
  if (!info) return undefined;
  const q = query ? `?${query}` : '';
  return `${info.url}/w/${encodeURIComponent(workspaceId)}${q}#token=${info.token}`;
}
