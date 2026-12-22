#!/usr/bin/env node
// LinkMap memory hooks for Claude Code. No dependencies.
//
//   session-start  Puts the workspace memory brief into Claude's context, at startup and again
//                  after /clear or a compaction, so what earlier sessions learned is not lost.
//   stop           Once per session, when the session changed code (or ran long) and saved
//                  nothing, asks Claude to save what it learned before it stops.
//
// Both do nothing when LinkMap is not running or the folder is in no LinkMap workspace, and
// never fail the agent: any problem means "no output".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findServer } from '../bridge/daemon.mjs';

const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
const SAVE_TOOLS = /(^|__)(remember|update_memory)$/;
const LONG_SESSION = 40;

/** Explains a silent exit when LINKMAP_HOOK_DEBUG is set. */
function debug(why) {
  if (process.env.LINKMAP_HOOK_DEBUG) process.stderr.write(`linkmap hook: ${why}\n`);
  return null;
}

async function readInput() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text ? JSON.parse(text) : {};
}

async function session(cwd) {
  const server = findServer();
  if (!server || !cwd) return debug(server ? 'no folder given' : 'LinkMap is not running');
  const response = await fetch(
    `${server.base}/api/v1/hooks/session?cwd=${encodeURIComponent(cwd)}`,
    { headers: { authorization: `Bearer ${server.key}` }, signal: AbortSignal.timeout(3000) },
  );
  if (!response.ok) return debug(`LinkMap answered ${response.status}`);
  const body = await response.json();
  return body.workspace ? body : debug(`no workspace contains ${cwd}`);
}

/** Tool names the agent used in this session, from the transcript. */
function toolsUsed(transcriptPath) {
  const names = [];
  if (!transcriptPath || !existsSync(transcriptPath)) return names;
  for (const line of readFileSync(transcriptPath, 'utf8').split('\n')) {
    if (!line.includes('"tool_use"')) continue;
    try {
      const content = JSON.parse(line).message?.content;
      if (!Array.isArray(content)) continue;
      for (const part of content) if (part?.type === 'tool_use') names.push(String(part.name));
    } catch {
      // A partial line while the transcript is being written.
    }
  }
  return names;
}

function remindedBefore(sessionId) {
  const dir = join(tmpdir(), 'linkmap-memory-hook');
  const file = join(dir, String(sessionId).replace(/[^\w-]/g, '_'));
  if (existsSync(file)) return true;
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, new Date().toISOString());
  return false;
}

async function main() {
  const event = process.argv[2];
  const input = await readInput();
  const found = await session(input.cwd ?? process.cwd());
  if (!found) return;

  if (event === 'session-start') {
    const text = found.brief
      ? `LinkMap memory for workspace "${found.workspace.name}" (saved by earlier sessions, other agents and the user; check it against the code before relying on it):\n${found.brief}\n\nUse the linkmap tools recall and context_for for more, and remember to save durable findings.`
      : `This folder is in LinkMap workspace "${found.workspace.name}", which has no memory saved yet. Save durable findings (decisions, conventions, gotchas) with the linkmap remember tool as you work.`;
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text },
      }),
    );
    return;
  }

  if (event === 'stop') {
    if (input.stop_hook_active || !found.remind || !input.session_id) return;
    const tools = toolsUsed(input.transcript_path);
    if (tools.some((t) => SAVE_TOOLS.test(t))) return;
    const changedCode = tools.some((t) => EDIT_TOOLS.test(t));
    if (!changedCode && tools.length < LONG_SESSION) return;
    if (remindedBefore(input.session_id)) return;
    process.stdout.write(
      JSON.stringify({
        decision: 'block',
        reason: `Before you finish: did this session teach you anything a later session in LinkMap workspace "${found.workspace.name}" should know? For example a decision and its reason, a convention, a gotcha, or how something works. If so, save each with the linkmap remember tool (one idea each, linked to the code with "about"; recall first to avoid duplicates). Do not save progress notes or secrets. If there is nothing worth keeping, just finish.`,
      }),
    );
  }
}

main().catch((error) => {
  // Never fail the agent; LINKMAP_HOOK_DEBUG=1 shows why a hook stayed silent.
  if (process.env.LINKMAP_HOOK_DEBUG) process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(0);
});
