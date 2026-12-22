import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const SESSION_DAYS = 30;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
const KEY_LENGTH = 64;
export const MIN_PASSWORD = 10;

interface Session {
  /** sha256 of the cookie value; the value itself is never stored. */
  hash: string;
  createdAt: string;
  expiresAt: string;
}

interface AccountFile {
  version: 1;
  username: string;
  salt: string;
  passwordHash: string;
  sessions: Session[];
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const derive = (password: string, salt: string) =>
  scryptSync(password.normalize('NFKC'), Buffer.from(salt, 'base64'), KEY_LENGTH, SCRYPT);

/**
 * The one owner account, in <home>/account.json (owner-only): username, scrypt password hash
 * and hashed session ids. Sessions outlive restarts so a restart does not sign anyone out.
 */
export class AccountStore {
  private readonly file: string;

  constructor(home: string) {
    this.file = join(home, 'account.json');
  }

  private read(): AccountFile | null {
    if (!existsSync(this.file)) return null;
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as AccountFile;
      return data.version === 1 && data.username && data.passwordHash ? data : null;
    } catch {
      return null;
    }
  }

  private write(data: AccountFile): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
    try {
      chmodSync(this.file, 0o600);
    } catch {
      // Windows ignores POSIX modes; the file sits in the user's own profile.
    }
  }

  exists(): boolean {
    return this.read() !== null;
  }

  username(): string | null {
    return this.read()?.username ?? null;
  }

  /** Creates the account. Fails when one exists, so nobody can replace the owner over HTTP. */
  create(username: string, password: string): void {
    if (this.exists()) throw new Error('An account already exists.');
    const salt = randomBytes(16).toString('base64');
    this.write({
      version: 1,
      username,
      salt,
      passwordHash: derive(password, salt).toString('base64'),
      sessions: [],
    });
  }

  verify(username: string, password: string): boolean {
    const data = this.read();
    // Hash anyway when there is no account or the name is wrong, so timing reveals nothing.
    const salt = data?.salt ?? randomBytes(16).toString('base64');
    const given = derive(password, salt);
    if (!data) return false;
    const expected = Buffer.from(data.passwordHash, 'base64');
    const sameName =
      username.length === data.username.length &&
      timingSafeEqual(Buffer.from(username), Buffer.from(data.username));
    return expected.length === given.length && timingSafeEqual(expected, given) && sameName;
  }

  /** Starts a session; returns the cookie value. */
  startSession(now = new Date()): string {
    const data = this.read();
    if (!data) throw new Error('No account.');
    const value = randomBytes(32).toString('base64url');
    const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
    data.sessions = [
      ...data.sessions.filter((s) => new Date(s.expiresAt) > now).slice(-19),
      { hash: sha256(value), createdAt: now.toISOString(), expiresAt: expires.toISOString() },
    ];
    this.write(data);
    return value;
  }

  /** The username for a live session, or null. */
  sessionUser(value: string | undefined, now = new Date()): string | null {
    if (!value) return null;
    const data = this.read();
    if (!data) return null;
    const hash = sha256(value);
    const live = data.sessions.some((s) => s.hash === hash && new Date(s.expiresAt) > now);
    return live ? data.username : null;
  }

  endSession(value: string | undefined): void {
    const data = this.read();
    if (!data || !value) return;
    const hash = sha256(value);
    data.sessions = data.sessions.filter((s) => s.hash !== hash);
    this.write(data);
  }

  /** Changes the password and signs out every other session. */
  changePassword(password: string, keep?: string): void {
    const data = this.read();
    if (!data) throw new Error('No account.');
    data.salt = randomBytes(16).toString('base64');
    data.passwordHash = derive(password, data.salt).toString('base64');
    const kept = keep ? sha256(keep) : null;
    data.sessions = data.sessions.filter((s) => s.hash === kept);
    this.write(data);
  }
}

/** Plain checks for a new username and password; returns a problem or null. */
export function credentialProblem(username: unknown, password: unknown): string | null {
  if (typeof username !== 'string' || !/^[\w.@-]{2,64}$/.test(username))
    return 'Use 2 to 64 letters, digits, dots, dashes, underscores or @ for the username.';
  if (typeof password !== 'string' || password.length < MIN_PASSWORD)
    return `Use at least ${MIN_PASSWORD} characters for the password.`;
  if (password.length > 256) return 'Use at most 256 characters for the password.';
  return null;
}
