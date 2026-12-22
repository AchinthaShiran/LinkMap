import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  readDaemonFile,
  removeDaemonFile,
  webUrlFor,
  writeDaemonFile,
} from '../src/daemon-file.js';

describe('daemon.json', () => {
  it('gives links to the running server and nothing once it stops', () => {
    const home = mkdtempSync(join(tmpdir(), 'linkmap-daemon-'));
    expect(webUrlFor(home, 'w1')).toBeUndefined();
    writeDaemonFile(home, { url: 'http://127.0.0.1:4820', token: 'abc' });
    expect(webUrlFor(home, 'w1', 'focus=n1')).toBe('http://127.0.0.1:4820/w/w1?focus=n1#token=abc');
    if (process.platform !== 'win32') {
      expect(statSync(join(home, 'daemon.json')).mode & 0o777).toBe(0o600);
    }
    removeDaemonFile(home);
    expect(readDaemonFile(home)).toBeUndefined();
  });

  it('ignores a file left by a server that crashed', () => {
    const home = mkdtempSync(join(tmpdir(), 'linkmap-daemon-'));
    writeFileSync(
      join(home, 'daemon.json'),
      JSON.stringify({ url: 'http://127.0.0.1:1', token: 'x', pid: 2 ** 22 + 12345 }),
    );
    expect(webUrlFor(home, 'w1')).toBeUndefined();
  });
});
