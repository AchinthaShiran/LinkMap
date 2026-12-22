import { basename } from 'node:path';
import {
  type CatalogueEntry,
  serviceById,
  serviceForImage,
  serviceForScheme,
} from './catalogue.js';

/** One connection found in a file: which service, where, and how it reads (no credentials). */
export interface FoundConnection {
  service: CatalogueEntry;
  line: number;
  /** e.g. "postgres://db.internal:5432/shop" or "image postgres:16". */
  detail: string;
  /** Host and port when the text names one; `${VAR}` when it comes from configuration. */
  host?: string;
}

/** Config files worth reading for connections, by name. */
export function isConfigFile(path: string): boolean {
  const name = basename(path).toLowerCase();
  return (
    name.startsWith('.env') ||
    /^(docker-)?compose[\w.-]*\.ya?ml$/.test(name) ||
    /^application([\w.-]*)\.(properties|ya?ml)$/.test(name) ||
    /^appsettings[\w.-]*\.json$/.test(name) ||
    /\.(properties|toml|ini|cfg)$/.test(name) ||
    name === 'settings.py' ||
    name === 'schema.prisma' ||
    name === 'ormconfig.json' ||
    name === 'knexfile.js' ||
    name === 'alembic.ini'
  );
}

/** scheme://rest, optionally after jdbc: and with a driver suffix (postgresql+asyncpg://). */
const URL_PATTERN =
  /\b(?:jdbc:)?(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|kafka|nats|mssql|sqlserver|sqlite|cassandra)(?:\+\w+)?:\/\/([^\s'"`<>,;)]*)/gi;
const IMAGE_PATTERN = /^\s*image:\s*["']?([\w./-]+)(?::([\w.-]+))?/gm;
const DJANGO_PATTERN = /django\.db\.backends\.(postgresql|mysql|sqlite3|oracle)/g;
const PRISMA_PATTERN = /provider\s*=\s*"(postgresql|mysql|sqlite|sqlserver|mongodb|cockroachdb)"/g;

const lineOf = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** Host, port and database of a connection's remainder, with any user and password dropped. */
function describe(scheme: string, rest: string): { detail: string; host?: string } {
  const withoutUser = rest.replace(/^[^@/]*@/, '');
  const [authority = '', ...path] = withoutUser.split('/');
  const host = authority.split('?')[0]?.replace(/^\[|\]$/g, '');
  const database = path[0]?.split('?')[0];
  const shown = `${scheme}://${host ?? ''}${database ? `/${database}` : ''}`;
  return { detail: shown, ...(host && !/^[.:]*$/.test(host) ? { host } : {}) };
}

/** Connections named in a file's text: URLs, container images, Django and Prisma settings. */
export function findConnections(path: string, text: string): FoundConnection[] {
  const found: FoundConnection[] = [];
  for (const m of text.matchAll(URL_PATTERN)) {
    const scheme = (m[1] ?? '').toLowerCase();
    const service = serviceForScheme(scheme);
    if (!service) continue;
    const rest = m[2] ?? '';
    const { detail, host } = describe(scheme, rest);
    found.push({
      service,
      line: lineOf(text, m.index ?? 0),
      detail,
      ...(host ? { host } : {}),
    });
  }
  if (/compose[\w.-]*\.ya?ml$/i.test(path)) {
    for (const m of text.matchAll(IMAGE_PATTERN)) {
      const service = serviceForImage(m[1] ?? '');
      if (!service) continue;
      found.push({
        service,
        line: lineOf(text, m.index ?? 0),
        detail: `image ${m[1]}${m[2] ? `:${m[2]}` : ''}`,
      });
    }
  }
  const settings: [RegExp, Record<string, string>][] = [
    [
      DJANGO_PATTERN,
      { postgresql: 'postgresql', mysql: 'mysql', sqlite3: 'sqlite', oracle: 'oracle' },
    ],
    [
      PRISMA_PATTERN,
      {
        postgresql: 'postgresql',
        cockroachdb: 'postgresql',
        mysql: 'mysql',
        sqlite: 'sqlite',
        sqlserver: 'sql-server',
        mongodb: 'mongodb',
      },
    ],
  ];
  for (const [pattern, ids] of settings) {
    for (const m of text.matchAll(pattern)) {
      const service = serviceById(ids[m[1] ?? ''] ?? '');
      if (service) {
        found.push({ service, line: lineOf(text, m.index ?? 0), detail: m[0] });
      }
    }
  }
  return found;
}
