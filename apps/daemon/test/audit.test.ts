import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AuditLog, redact, toCsv } from '../src/audit.js';
import { SignInThrottle } from '../src/auth.js';

const entry = { actorKind: 'owner' as const, actor: 'ada', workspace: null, target: null };

describe('audit trail', () => {
  it('keeps 90 days by default, prunes older entries, and can keep everything', () => {
    const log = new AuditLog(mkdtempSync(join(tmpdir(), 'linkmap-audit-')));
    log.record({ ...entry, action: 'old', detail: null });
    expect(log.retentionDays()).toBe(90);
    expect(log.prune(new Date(Date.now() + 91 * 86_400_000))).toBe(1);
    log.record({ ...entry, action: 'kept', detail: null });
    log.setRetentionDays(0);
    expect(log.prune(new Date(Date.now() + 5000 * 86_400_000))).toBe(0);
    expect(log.count()).toBe(1);
    log.close();
  });

  it('hides secrets and exports CSV that spreadsheets cannot run', () => {
    expect(redact({ password: 'x', nested: { apiKey: 'k', name: 'n' } })).toEqual({
      password: '[hidden]',
      nested: { apiKey: '[hidden]', name: 'n' },
    });
    const csv = toCsv([
      {
        id: 1,
        at: '2026-01-01T00:00:00Z',
        ...entry,
        action: '=HYPERLINK("x")',
        ok: true,
        detail: { a: 'b,c' },
      },
    ]);
    expect(csv.split('\r\n')[0]).toBe('id,time,actor_kind,actor,action,workspace,target,ok,detail');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"{""a"":""b,c""}"');
  });
});

describe('sign-in throttle', () => {
  it('pauses after 5 failures, doubles each time, and forgets on success', () => {
    let now = 0;
    const t = new SignInThrottle(() => now);
    const fail = (n: number) => {
      for (let i = 0; i < n; i++) t.failed('a');
    };
    fail(4);
    expect(t.wait('a')).toBe(0);
    fail(1);
    expect(t.wait('a')).toBe(30_000);
    expect(t.wait('b')).toBe(0);
    now += 30_000;
    fail(5);
    expect(t.wait('a')).toBe(60_000);
    for (let i = 0; i < 10; i++) {
      now += 15 * 60_000;
      fail(5);
    }
    expect(t.wait('a')).toBe(15 * 60_000);
    t.succeeded('a');
    expect(t.wait('a')).toBe(0);
  });
});

describe('redact', () => {
  it('removes secrets inside text, not only under secret field names', () => {
    const out = redact({ body: 'deploy with api_key=abcd1234efgh please' }) as { body: string };
    expect(out.body).not.toContain('abcd1234efgh');
    expect(out.body).toContain('deploy with');
  });
});
