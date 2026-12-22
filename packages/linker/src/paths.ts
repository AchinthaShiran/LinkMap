/** A path split into segments; `*` stands for any single segment. */
export interface NormalizedPath {
  segments: string[];
  /** Host when the URL was absolute and not local, e.g. "api.stripe.com". */
  externalHost?: string;
}

export const WILDCARD = '*';

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/;

/**
 * Turns '/api/orders/{}', '/api/orders/:id', 'http://localhost:3000/api/orders/{id}?x=1'
 * into the same segments: ['api', 'orders', '*'].
 */
export function normalizePath(raw: string): NormalizedPath {
  let path = raw.trim();
  let externalHost: string | undefined;

  const absolute = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)(.*)$/i.exec(path);
  if (absolute) {
    const host = absolute[1] ?? '';
    // A host that is itself dynamic ("{}") is just an unknown base.
    if (host && !host.includes('{}') && !LOCAL_HOSTS.test(host)) externalHost = host;
    path = absolute[2] ?? '';
  }
  path = path.replace(/[?#].*$/, '');

  const segments = path
    .split('/')
    .filter(Boolean)
    .map((s) => (isParam(s) ? WILDCARD : s.toLowerCase()));
  return externalHost === undefined ? { segments } : { segments, externalHost };
}

function isParam(segment: string): boolean {
  return (
    segment.includes('{}') ||
    segment.startsWith(':') ||
    segment.includes('*') ||
    /^\{[^}]*\}$/.test(segment) ||
    /^\[[^\]]+\]$/.test(segment)
  );
}

export function joinPaths(...parts: string[]): string {
  const joined = parts
    .map((p) => p.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  return `/${joined}`;
}

/** Resolves './x' relative to 'src/a/b.js' -> 'src/a/x'. Returns undefined for packages. */
export function resolveRelative(fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const parts = fromFile.split('/').slice(0, -1);
  for (const piece of specifier.split('/')) {
    if (piece === '.' || piece === '') continue;
    if (piece === '..') parts.pop();
    else parts.push(piece);
  }
  return parts.join('/');
}

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

/** Candidate file paths for an import, in the order Node/TS bundlers try them. */
export function moduleCandidates(base: string): string[] {
  const withoutJs = base.replace(/\.(m|c)?jsx?$/, '');
  const stems = withoutJs === base ? [base] : [base, withoutJs];
  const out: string[] = [];
  for (const stem of stems) {
    out.push(stem);
    for (const ext of EXTENSIONS) out.push(stem + ext);
    for (const ext of EXTENSIONS) out.push(`${stem}/index${ext}`);
  }
  return out;
}
