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
 * - API calls must carry the per-session bearer token.
 */
export function createGuard(options: {
  token: string;
  allowedHosts: () => string[];
  /** A lasting key that opens /api/mcp only, for MCP client configs. */
  mcpKey?: string;
}) {
  const expected = Buffer.from(options.token);
  const mcpKey = options.mcpKey ? Buffer.from(options.mcpKey) : null;
  const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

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

    const header = request.headers.authorization ?? '';
    const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
    const path = request.url.split('?')[0];
    const mcpOnly =
      mcpKey &&
      (path === `${API_PREFIX}/mcp` || path === `${API_PREFIX}/mcp/`) &&
      same(given, mcpKey);
    if (!same(given, expected) && !mcpOnly) {
      return deny(reply, 401, 'unauthorized', 'Missing or invalid session token.');
    }
  };
}

async function deny(reply: FastifyReply, status: number, error: string, message: string) {
  await reply.code(status).send({ error, message });
}
