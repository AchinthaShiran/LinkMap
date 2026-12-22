import { API_PREFIX } from '@linkmap/api-contract';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { type AccountStore, credentialProblem, MIN_PASSWORD, SESSION_DAYS } from './account.js';
import type { AuditLog } from './audit.js';
import { CSRF_HEADER, readCookie, SESSION_COOKIE } from './security.js';

const MAX_FAILURES = 5;
const FIRST_PAUSE_MS = 30_000;
const LONGEST_PAUSE_MS = 15 * 60_000;
const FORGET_AFTER_MS = 60 * 60_000;

interface Attempts {
  failures: number;
  /** How many pauses this source has had; each one doubles the next. */
  pauses: number;
  lockedUntil: number;
  lastFailure: number;
}

/**
 * Wrong-password pauses, kept per source address. After 5 wrong passwords a source waits 30 s;
 * every further pause doubles, up to 15 minutes. A correct password, or an hour without
 * failures, starts the source afresh.
 */
export class SignInThrottle {
  private readonly sources = new Map<string, Attempts>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Milliseconds this source must still wait, or 0. */
  wait(source: string): number {
    const a = this.sources.get(source);
    return a ? Math.max(0, a.lockedUntil - this.now()) : 0;
  }

  failed(source: string): void {
    const now = this.now();
    let a = this.sources.get(source);
    if (!a || now - a.lastFailure > FORGET_AFTER_MS) {
      a = { failures: 0, pauses: 0, lockedUntil: 0, lastFailure: now };
    }
    a.failures += 1;
    a.lastFailure = now;
    if (a.failures >= MAX_FAILURES) {
      a.lockedUntil = now + Math.min(FIRST_PAUSE_MS * 2 ** a.pauses, LONGEST_PAUSE_MS);
      a.pauses += 1;
      a.failures = 0;
    }
    this.sources.set(source, a);
    if (this.sources.size > 1000) {
      for (const [k, v] of this.sources)
        if (now - v.lastFailure > FORGET_AFTER_MS) this.sources.delete(k);
    }
  }

  succeeded(source: string): void {
    this.sources.delete(source);
  }
}

const waitText = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`;
};

/**
 * Sign-in for the one owner account: status, first-run setup, sign in, sign out and password
 * change. The guard leaves /auth open, so every route here checks what it needs.
 */
export function registerAuth(app: FastifyInstance, account: AccountStore, audit: AuditLog): void {
  const base = `${API_PREFIX}/auth`;
  const throttle = new SignInThrottle();

  const cookie = (value: string, maxAge: number) =>
    `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
  const session = (req: FastifyRequest) => readCookie(req.headers.cookie, SESSION_COOKIE);
  const fromPage = (req: FastifyRequest, reply: FastifyReply) => {
    if (req.headers[CSRF_HEADER] === '1') return true;
    void reply.code(403).send({ error: 'missing_header', message: 'Use the LinkMap page.' });
    return false;
  };
  const body = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;

  app.get(`${base}/status`, async (req) => ({
    setUp: account.exists(),
    username: account.sessionUser(session(req)),
    minPassword: MIN_PASSWORD,
  }));

  app.post(`${base}/setup`, async (req, reply) => {
    if (!fromPage(req, reply)) return;
    if (account.exists()) {
      return reply
        .code(409)
        .send({ error: 'exists', message: 'An account already exists. Sign in.' });
    }
    const { username, password } = body(req);
    const problem = credentialProblem(username, password);
    if (problem) return reply.code(400).send({ error: 'invalid', message: problem });
    account.create(username as string, password as string);
    audit.record({
      actorKind: 'owner',
      actor: username as string,
      action: 'auth.account_created',
      workspace: null,
      target: null,
      detail: null,
    });
    reply.header('set-cookie', cookie(account.startSession(), SESSION_DAYS * 86_400));
    return { username };
  });

  app.post(`${base}/login`, async (req, reply) => {
    if (!fromPage(req, reply)) return;
    const { username, password } = body(req);
    const wait = throttle.wait(req.ip);
    if (wait > 0) {
      reply.header('retry-after', String(Math.ceil(wait / 1000)));
      return reply.code(429).send({
        error: 'locked',
        message: `Too many wrong passwords. Wait ${waitText(wait)}, then try again.`,
      });
    }
    const name = typeof username === 'string' ? username.slice(0, 64) : '';
    const ok = typeof password === 'string' && account.verify(name, password.slice(0, 256));
    audit.record({
      actorKind: 'owner',
      actor: name || '(blank)',
      action: ok ? 'auth.signed_in' : 'auth.sign_in_failed',
      workspace: null,
      target: null,
      ok,
      detail: { ip: req.ip },
    });
    if (!ok) {
      throttle.failed(req.ip);
      return reply
        .code(401)
        .send({ error: 'wrong_password', message: 'That username and password do not match.' });
    }
    throttle.succeeded(req.ip);
    reply.header('set-cookie', cookie(account.startSession(), SESSION_DAYS * 86_400));
    return { username: name };
  });

  app.post(`${base}/logout`, async (req, reply) => {
    if (!fromPage(req, reply)) return;
    const user = account.sessionUser(session(req));
    account.endSession(session(req));
    if (user) {
      audit.record({
        actorKind: 'owner',
        actor: user,
        action: 'auth.signed_out',
        workspace: null,
        target: null,
        detail: null,
      });
    }
    reply.header('set-cookie', cookie('', 0));
    return { ok: true };
  });

  app.post(`${base}/password`, async (req, reply) => {
    if (!fromPage(req, reply)) return;
    const user = account.sessionUser(session(req));
    if (!user)
      return reply.code(401).send({ error: 'unauthorized', message: 'Sign in to LinkMap.' });
    const { current, next } = body(req);
    if (typeof current !== 'string' || !account.verify(user, current)) {
      audit.record({
        actorKind: 'owner',
        actor: user,
        action: 'auth.password_change_failed',
        workspace: null,
        target: null,
        ok: false,
        detail: null,
      });
      return reply
        .code(400)
        .send({ error: 'wrong_password', message: 'Your current password is not right.' });
    }
    const problem = credentialProblem(user, next);
    if (problem) return reply.code(400).send({ error: 'invalid', message: problem });
    account.changePassword(next as string, session(req));
    audit.record({
      actorKind: 'owner',
      actor: user,
      action: 'auth.password_changed',
      workspace: null,
      target: null,
      detail: { otherSessionsEnded: true },
    });
    return { ok: true };
  });
}
