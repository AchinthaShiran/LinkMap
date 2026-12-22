import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateToken } from './security.js';

/**
 * A key for Claude Code and other MCP clients that survives restarts, unlike the session token,
 * so an .mcp.json can point at the running server. It only opens the /api/mcp endpoint.
 * Stored owner-only in <home>/mcp-key.
 */
export function readOrCreateMcpKey(home: string): string {
  const file = join(home, 'mcp-key');
  if (existsSync(file)) {
    const key = readFileSync(file, 'utf8').trim();
    if (key.length >= 32) return key;
  }
  const key = generateToken();
  mkdirSync(home, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, key, { mode: 0o600 });
  renameSync(tmp, file);
  try {
    chmodSync(file, 0o600);
  } catch {
    // Windows ignores POSIX modes; the file sits in the user's own profile.
  }
  return key;
}
