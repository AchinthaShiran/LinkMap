import { randomBytes, timingSafeEqual } from 'node:crypto';
import { API_PREFIX } from '@linkmap/api-contract';
import type { FastifyReply, FastifyRequest } from 'fastify';

export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Guards for a server that is only meant for the local user:
 * - Host must be the loopback address we listen on (blocks DNS rebinding).
 * - Origin, when sent, must be that same address (blocks other websites).
 * - API calls need one of: the owner's sign-in cookie (plus the x-linkmap header on changes),
 *   the lasting MCP key (the MCP endpoint and the read-only hook routes only), or the internal bearer token (tests, tools).
 * - The sign-in routes under /auth are open, and check what they need themselves.
 */
export function createGuard(options: {
  token: string;
  allowedHosts: () => string[];
  /** A lasting key that opens the MCP endpoint only, for MCP client configs. */
  mcpKey?: string;
  /** The username for a sign-in cookie value, or null. */
  sessionUser?: (cookie: string | undefined) => string | null;
}) {
  const expected = Buffer.from(options.token);
  const mcpKey = options.mcpKey ? Buffer.from(options.mcpKey) : null;
  const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
  const mcpPath = `${API_PREFIX}/mcp`;
  const authPath = `${API_PREFIX}/auth/`;

  return async function guard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const allowed = options.allowedHosts();
    const host = request.headers.host ?? '';
    if (!allowed.includes(host)) {
      return deny(reply, 421, 'bad_host', 'Requests must use the local address.');
    }
    const origin = request.headers.origin;
    if (origin && !allowed.some((h) => origin === `http://${h}`)) {
      return deny(reply, 403, 'bad_origin', 'Cross-origin requests are not allowed.');
    }
    if (!request.url.startsWith('/api/')) return;
    const path = request.url.split('?')[0] ?? '';
    if (path.startsWith(authPath)) return;

    const header = request.headers.authorization ?? '';
    const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
    if (given.length > 0 && same(given, expected)) {
      setCaller(request, { kind: 'owner', name: 'owner' });
      return;
    }
    const forAgents =
      path === mcpPath ||
      path === `${mcpPath}/` ||
      (request.method === 'GET' && path.startsWith(`${API_PREFIX}/hooks/`));
    if (mcpKey && forAgents && same(given, mcpKey)) {
      setCaller(request, { kind: 'agent', name: 'agent' });
      return;
    }
    const user = options.sessionUser?.(readCookie(request.headers.cookie, SESSION_COOKIE));
    if (user) {
      const changes = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
      if (changes && request.headers[CSRF_HEADER] !== '1') {
        return deny(reply, 403, 'missing_header', 'Changes must come from the LinkMap page.');
      }
      setCaller(request, { kind: 'owner', name: user });
      return;
    }
    return deny(reply, 401, 'unauthorized', 'Sign in to LinkMap.');
  };
}

async function deny(reply: FastifyReply, status: number, error: string, message: string) {
  await reply.code(status).send({ error, message });
}

export const SESSION_COOKIE = 'linkmap_session';
/** Sent by the web app on every change; other sites cannot set it without a CORS preflight. */
export const CSRF_HEADER = 'x-linkmap';

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** Who made a request, once the guard has let it through. */
export interface Caller {
  kind: 'owner' | 'agent';
  name: string;
}

const callers = new WeakMap<object, Caller>();
export const callerOf = (request: FastifyRequest): Caller | undefined => callers.get(request.raw);
export const setCaller = (request: FastifyRequest, caller: Caller) =>
  callers.set(request.raw, caller);
