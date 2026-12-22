import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readOrCreateMcpKey } from '../src/mcp-key.js';

describe('MCP key', () => {
  it('is created once and kept across restarts', () => {
    const home = mkdtempSync(join(tmpdir(), 'linkmap-key-'));
    const key = readOrCreateMcpKey(home);
    expect(key.length).toBeGreaterThanOrEqual(32);
    expect(readOrCreateMcpKey(home)).toBe(key);
    expect(readFileSync(join(home, 'mcp-key'), 'utf8')).toBe(key);
  });
});
