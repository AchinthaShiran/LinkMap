import { randomBytes, timingSafeEqual } from 'node:crypto';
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
export function createGuard(options: { token: string; allowedHosts: () => string[] }) {
  const expected = Buffer.from(options.token);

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
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return deny(reply, 401, 'unauthorized', 'Missing or invalid session token.');
    }
  };
}

async function deny(reply: FastifyReply, status: number, error: string, message: string) {
  await reply.code(status).send({ error, message });
}
