import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { API_PREFIX } from '@linkmap/api-contract';
import type { FastifyInstance } from 'fastify';

const STARTUP_GRACE_MS = 1500;

export type Launch = (command: string, args: string[]) => Promise<void>;

/** Finds a command on PATH, including Windows extensions such as .exe and .cmd. */
export function onPath(command: string): string | undefined {
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';').filter(Boolean)
      : [''];
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean))
    for (const ext of exts) {
      const file = join(dir, command + ext);
      if (existsSync(file)) return file;
    }
  return undefined;
}

/** Starts a fixed command in the background; rejects if it is missing or fails at once. */
export const launchDetached: Launch = (command, args) =>
  new Promise((resolve, reject) => {
    if (!onPath(command)) {
      reject(Object.assign(new Error(`${command} not found`), { code: 'ENOENT' }));
      return;
    }
    // Windows .cmd shims need a shell. The command line is built only from fixed strings.
    const child =
      process.platform === 'win32'
        ? spawn([command, ...args].join(' '), {
            shell: true,
            stdio: 'ignore',
            detached: true,
            windowsHide: true,
          })
        : spawn(command, args, { stdio: 'ignore', detached: true });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(), STARTUP_GRACE_MS);
    child.once('error', (error) => finish(error));
    child.once('exit', (code) =>
      finish(code === 0 ? undefined : new Error(`${command} exited with code ${code}`)),
    );
  });

/**
 * POST starts the Claude Console browser sign-in (`ant auth login`) on this computer.
 * Nothing from the request reaches the process.
 */
export function registerConsoleLogin(app: FastifyInstance, launch: Launch = launchDetached) {
  app.post(`${API_PREFIX}/assistant/console-login`, async (_req, reply) => {
    try {
      await launch('ant', ['auth', 'login']);
      return { started: true };
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return reply.code(missing ? 404 : 500).send({
        error: missing ? 'ant_missing' : 'launch_failed',
        message: missing
          ? 'The ant command was not found. Install the Anthropic CLI, then try again.'
          : `Could not start ant auth login: ${(error as Error).message}`,
      });
    }
  });
}
