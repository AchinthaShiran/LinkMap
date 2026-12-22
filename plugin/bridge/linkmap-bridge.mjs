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
/** The server's session for this agent; lets LinkMap ask questions (approvals) mid-call. */
let sessionId;
/** The agent's initialize request, replayed when LinkMap restarted and forgot the session. */
let initMessage;

const headersFor = (target) => ({
  authorization: `Bearer ${target.key}`,
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  'user-agent': `${clientName} (linkmap-bridge)`,
  ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
});

/** Writes each message of a JSON or SSE response as it arrives. `emit` decides where it goes. */
async function relay(response, emit) {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('text/event-stream')) {
    const text = await response.text();
    if (!text) return;
    const parsed = JSON.parse(text);
    for (const m of Array.isArray(parsed) ? parsed : [parsed]) emit(m);
    return;
  }
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart())
      .join('\n');
    if (data) emit(JSON.parse(data));
  };
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let cut = buffer.search(/\r?\n\r?\n/);
    while (cut !== -1) {
      flush(buffer.slice(0, cut));
      buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, '');
      cut = buffer.search(/\r?\n\r?\n/);
    }
  }
  if (buffer.trim()) flush(buffer);
}

const post = (target, message) =>
  fetch(target.url, { method: 'POST', headers: headersFor(target), body: JSON.stringify(message) });

/** Starts a new session after LinkMap restarted, without bothering the agent. */
async function reconnect(target) {
  sessionId = undefined;
  if (!initMessage) return false;
  const response = await post(target, { ...initMessage, id: `linkmap-bridge-${Date.now()}` });
  if (!response.ok) return false;
  sessionId = response.headers.get('mcp-session-id') ?? undefined;
  await relay(response, () => null);
  await post(target, { jsonrpc: '2.0', method: 'notifications/initialized' });
  return true;
}

/** Sends one message to the server and relays its reply to the agent. */
async function forward(target, message, retried = false) {
  const response = await post(target, message);
  if (response.status === 404 && sessionId && !retried && (await reconnect(target))) {
    return forward(target, message, true);
  }
  const sid = response.headers.get('mcp-session-id');
  if (sid) sessionId = sid;
  if (response.status === 202 || response.status === 204) return;
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok && !type.includes('json') && !type.includes('event-stream')) {
    fail(
      message.id,
      `LinkMap answered ${response.status}. ${response.status === 401 ? 'The MCP key changed; restart the agent.' : ''}`.trim(),
    );
    return;
  }
  await relay(response, write);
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
    if (message.method === 'initialize') initMessage = message;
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
