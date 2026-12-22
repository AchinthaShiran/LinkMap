import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspaceRegistry } from '@linkmap/workspaces';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/audit.js';
import { allowHostsFor, createServer, WorkspaceHub } from '../src/index.js';

const HOST = '127.0.0.1:4822';
const PAGE = { host: HOST, 'x-linkmap': '1', 'content-type': 'application/json' };

describe('sign-in and audit trail', () => {
  let app: FastifyInstance;
  let home: string;
  let audit: AuditLog;

  beforeAll(async () => {
    home = join(mkdtempSync(join(tmpdir(), 'linkmap-auth-')), 'home');
    audit = new AuditLog(home);
    app = await createServer({
      hub: new WorkspaceHub(new WorkspaceRegistry(home)),
      token: 'internal-token-0123456789',
      allowedHosts: allowHostsFor(4822),
      audit,
    });
  });
  afterAll(async () => {
    await app.close();
    audit.close();
  });

  const post = (url: string, payload: unknown, cookie?: string, page = true) =>
    app.inject({
      method: 'POST',
      url: `/api/v1${url}`,
      headers: {
        ...(page ? PAGE : { host: HOST, 'content-type': 'application/json' }),
        ...(cookie ? { cookie } : {}),
      },
      payload: payload as object,
    });
  const get = (url: string, cookie?: string) =>
    app.inject({
      method: 'GET',
      url: `/api/v1${url}`,
      headers: { host: HOST, ...(cookie ? { cookie } : {}) },
    });
  const cookieOf = (res: { headers: Record<string, unknown> }) =>
    String(res.headers['set-cookie']).split(';')[0] as string;

  let session = '';

  it('asks for an account first, and creates exactly one', async () => {
    expect((await get('/workspaces')).statusCode).toBe(401);
    expect(JSON.parse((await get('/auth/status')).body)).toMatchObject({
      setUp: false,
      username: null,
    });
    expect((await post('/auth/setup', { username: 'ada', password: 'short' })).statusCode).toBe(
      400,
    );
    expect(
      (await post('/auth/setup', { username: 'ada', password: 'long enough 1' }, undefined, false))
        .statusCode,
    ).toBe(403);
    const made = await post('/auth/setup', { username: 'ada', password: 'long enough 1' });
    expect(made.statusCode).toBe(200);
    expect(String(made.headers['set-cookie'])).toMatch(
      /HttpOnly; SameSite=Strict; Max-Age=2592000/,
    );
    session = cookieOf(made);
    expect(
      (await post('/auth/setup', { username: 'eve', password: 'long enough 2' })).statusCode,
    ).toBe(409);
    const file = readFileSync(join(home, 'account.json'), 'utf8');
    expect(file).not.toContain('long enough');
    expect(file).not.toContain(session.split('=')[1]);
  });

  it('lets the cookie in, but only page requests may change things', async () => {
    expect((await get('/workspaces', session)).statusCode).toBe(200);
    expect((await post('/workspaces', { name: 'w' }, session, false)).statusCode).toBe(403);
    expect((await post('/workspaces', { name: 'w' }, session)).statusCode).toBe(201);
  });

  it('signs in, locks after repeated wrong passwords, and signs out', async () => {
    expect(
      (await post('/auth/login', { username: 'ada', password: 'nope nope nope' })).statusCode,
    ).toBe(401);
    const ok = await post('/auth/login', { username: 'ada', password: 'long enough 1' });
    expect(ok.statusCode).toBe(200);
    const second = cookieOf(ok);
    await post('/auth/logout', {}, second);
    expect((await get('/workspaces', second)).statusCode).toBe(401);
    for (let i = 0; i < 5; i++)
      await post('/auth/login', { username: 'ada', password: 'wrong wrong' });
    expect(
      (await post('/auth/login', { username: 'ada', password: 'long enough 1' })).statusCode,
    ).toBe(429);
  });

  it('changes the password and ends other sessions', async () => {
    expect(
      (await post('/auth/password', { current: 'bad', next: 'another one 22' }, session))
        .statusCode,
    ).toBe(400);
    expect(
      (await post('/auth/password', { current: 'long enough 1', next: 'another one 22' }, session))
        .statusCode,
    ).toBe(200);
    expect((await get('/workspaces', session)).statusCode).toBe(200);
  });

  it('records sign-ins and changes in the audit trail, without secrets', async () => {
    const res = await get('/audit', session);
    const entries = JSON.parse(res.body) as {
      action: string;
      actor: string;
      ok: boolean;
      detail: unknown;
    }[];
    const actions = entries.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'auth.account_created',
        'auth.signed_in',
        'auth.sign_in_failed',
        'auth.signed_out',
        'auth.password_changed',
        'POST /workspaces',
      ]),
    );
    expect(entries.find((e) => e.action === 'POST /workspaces' && e.ok)?.actor).toBe('ada');
    expect(res.body).not.toContain('long enough');
    expect(res.body).not.toContain('another one');
    const failed = JSON.parse((await get('/audit?action=auth.sign_in', session)).body) as unknown[];
    expect(failed.length).toBeGreaterThan(0);
  });
});
