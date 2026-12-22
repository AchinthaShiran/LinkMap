// Finds the LinkMap server the user runs (`linkmap serve`). Shared by the MCP bridge and hooks.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const HOME = resolve(process.env.LINKMAP_HOME || join(homedir(), '.linkmap'));

/** The running server's base URL and MCP key, or null. Read fresh, so a restart is picked up. */
export function findServer() {
  try {
    const info = JSON.parse(readFileSync(join(HOME, 'daemon.json'), 'utf8'));
    const key = readFileSync(join(HOME, 'mcp-key'), 'utf8').trim();
    if (typeof info.url !== 'string' || !key) return null;
    try {
      process.kill(info.pid, 0);
    } catch (error) {
      if (error.code === 'ESRCH') return null;
    }
    return { base: info.url, key };
  } catch {
    return null;
  }
}
