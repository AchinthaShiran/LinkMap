#!/usr/bin/env node
// LinkMap MCP bridge for the Claude Code plugin. No dependencies: Node 22.13+ only.
//
// Speaks MCP over stdio to the agent and passes every message to the LinkMap server the user
// already runs (`linkmap serve`), found through <home>/daemon.json and <home>/mcp-key. The agent
// therefore always talks to the current LinkMap, under the user's own settings and audit trail.
// When no server runs, it starts `linkmap mcp` instead; when LinkMap is not installed either, it
// answers with how to get it.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const HOME = resolve(process.env.LINKMAP_HOME || join(homedir(), '.linkmap'));
const MCP_PATH = '/api/v1/mcp';
const HELP =
  'LinkMap is not running. Start it with `linkmap serve` (to install it, see https://github.com/AchinthaShiran/LinkMap), then reconnect the linkmap MCP server with /mcp.';

/** The running server's address and key, or null. Read fresh, so a restart is picked up. */
function server() {
  try {
    const info = JSON.parse(readFileSync(join(HOME, 'daemon.json'), 'utf8'));
    const key = readFileSync(join(HOME, 'mcp-key'), 'utf8').trim();
    if (typeof info.url !== 'string' || !key) return null;
    try {
      process.kill(info.pid, 0);
    } catch (error) {
      if (error.code === 'ESRCH') return null;
    }
    return { url: `${info.url}${MCP_PATH}`, key };
  } catch {
    return null;
  }
}

const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const fail = (id, message) => {
  if (id !== undefined && id !== null)
    write({ jsonrpc: '2.0', id, error: { code: -32000, message } });
};

/** Starts `linkmap mcp` and hands it this process's stdio. */
function runLocal() {
  const child = spawn('linkmap', ['mcp'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  child.on('error', () => null);
  child.on('exit', (code) => process.exit(code ?? 1));
  return new Promise((resolveStarted) => {
    child.once('spawn', () => resolveStarted(true));
    child.once('error', () => resolveStarted(false));
  });
}

let clientName = 'claude-code';

/** Sends one message to the server and writes whatever comes back (JSON or SSE) to stdout. */
async function forward(target, message) {
  const response = await fetch(target.url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${target.key}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'user-agent': `${clientName} (linkmap-bridge)`,
    },
    body: JSON.stringify(message),
  });
  if (response.status === 202 || response.status === 204) return;
  const type = response.headers.get('content-type') ?? '';
  const text = await response.text();
  if (!response.ok && !type.includes('json') && !type.includes('event-stream')) {
    fail(
      message.id,
      `LinkMap answered ${response.status}. ${response.status === 401 ? 'The MCP key changed; restart the agent.' : ''}`.trim(),
    );
    return;
  }
  if (type.includes('text/event-stream')) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (data) write(JSON.parse(data));
    }
    return;
  }
  if (!text) return;
  const parsed = JSON.parse(text);
  for (const m of Array.isArray(parsed) ? parsed : [parsed]) write(m);
}

async function main() {
  if (!server()) {
    if (process.env.LINKMAP_BRIDGE_NO_LOCAL !== '1' && (await runLocal())) return;
  }
  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.method === 'initialize' && message.params?.clientInfo?.name) {
      clientName =
        String(message.params.clientInfo.name)
          .replace(/[^\w.@-]/g, '')
          .slice(0, 40) || clientName;
    }
    const target = server();
    if (!target) {
      fail(message.id, HELP);
      return;
    }
    forward(target, message).catch(() =>
      fail(message.id, 'LinkMap stopped answering. Start it again with `linkmap serve`.'),
    );
  });
  lines.on('close', () => process.exit(0));
}

void main();
