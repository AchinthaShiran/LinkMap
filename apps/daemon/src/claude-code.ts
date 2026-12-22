import { execFile } from 'node:child_process';
import { API_PREFIX, type ClaudeCodeStatus } from '@linkmap/api-contract';
import type { FastifyInstance } from 'fastify';
import { onPath } from './console-login.js';

const TIMEOUT_MS = 20_000;

/** Runs the Claude Code CLI with fixed arguments; resolves with its exit code. */
export type ClaudeRunner = (args: string[]) => Promise<{ code: number; output: string }>;

export const runClaude: ClaudeRunner = (args) =>
  new Promise((resolve, reject) => {
    const file = onPath('claude');
    if (!file) {
      reject(Object.assign(new Error('claude not found'), { code: 'ENOENT' }));
      return;
    }
    // A .cmd shim needs a shell on Windows; every argument here is a fixed string or the
    // path of this LinkMap build, quoted.
    const shell = /\.(cmd|bat)$/i.test(file);
    const argv = shell ? args.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '')}"` : a)) : args;
    execFile(
      shell ? `"${file}"` : file,
      argv,
      { timeout: TIMEOUT_MS, windowsHide: true, shell },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({ code, output: `${stdout}${stderr}`.trim() });
      },
    );
  });

/**
 * GET: whether Claude Code is installed and has LinkMap as an MCP server.
 * POST: adds LinkMap to Claude Code for this user (`claude mcp add --scope user`).
 */
export function registerClaudeCode(
  app: FastifyInstance,
  cliPath: () => string | null,
  run: ClaudeRunner = runClaude,
  /** The running server's MCP address and lasting key; when set, Claude Code connects over HTTP. */
  http?: (host: string | undefined) => { url: string; key: string } | null,
): void {
  const route = `${API_PREFIX}/assistant/claude-code`;

  const status = async (): Promise<ClaudeCodeStatus> => {
    try {
      const result = await run(['mcp', 'get', 'linkmap']);
      return {
        installed: true,
        connected: result.code === 0,
        canConnect: cliPath() !== null || http !== undefined,
      };
    } catch {
      return { installed: false, connected: false, canConnect: false };
    }
  };

  app.get(route, status);

  app.post(route, async (req, reply) => {
    const cli = cliPath();
    const remote = http?.(req.headers.host) ?? null;
    if (!cli && !remote) {
      return reply.code(409).send({
        error: 'not_packaged',
        message: 'Start LinkMap with the linkmap command to connect Claude Code from here.',
      });
    }
    try {
      // Replace an older entry, for example one pointing at a previous build.
      await run(['mcp', 'remove', '--scope', 'user', 'linkmap']);
      const added = await run(
        remote
          ? [
              'mcp',
              'add',
              '--scope',
              'user',
              '--transport',
              'http',
              'linkmap',
              remote.url,
              '--header',
              `Authorization: Bearer ${remote.key}`,
            ]
          : ['mcp', 'add', '--scope', 'user', 'linkmap', '--', 'node', cli ?? '', 'mcp'],
      );
      if (added.code !== 0) {
        return reply.code(500).send({
          error: 'claude_failed',
          message: `Claude Code did not add LinkMap: ${added.output.slice(0, 300) || `exit code ${added.code}`}`,
        });
      }
    } catch {
      return reply.code(404).send({
        error: 'claude_missing',
        message: 'The claude command was not found. Install Claude Code, then try again.',
      });
    }
    return status();
  });
}
