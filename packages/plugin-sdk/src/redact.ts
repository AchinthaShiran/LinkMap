/**
 * Removes likely secrets from text before it is stored or shown.
 * Patterns follow common gitleaks rules; better to over-redact a snippet than leak a key.
 */
const PATTERNS: RegExp[] = [
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g, // Stripe
  /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}\b/g, // OpenAI / Anthropic style keys
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API key
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, // GitHub tokens
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, // Slack tokens
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@/gi, // credentials in URLs: scheme://user:pass@
];

/** Assignments like password = "x", apiKey: 'x', SECRET="x". */
const ASSIGNMENT =
  /\b([A-Za-z_]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key)[A-Za-z_]*)(\s*[:=]\s*)(['"`])[^'"`]{4,}\3/gi;

/** Bearer tokens, keeping the scheme word so the snippet still reads naturally. */
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/g;

/** Secret-looking query parameters: ?api_key=x, &token=x, &sig=x. */
const QUERY_SECRET =
  /([?&](?:api[_-]?key|key|token|access[_-]?token|auth|secret|password|sig|signature)=)[^&#\s'"`]+/gi;

export const REDACTED = '«redacted»';

export function redactSecrets(text: string): string {
  let out = text.replace(
    ASSIGNMENT,
    (_m, name: string, sep: string, q: string) => `${name}${sep}${q}${REDACTED}${q}`,
  );
  out = out.replace(BEARER, `$1${REDACTED}`).replace(QUERY_SECRET, `$1${REDACTED}`);
  for (const pattern of PATTERNS) {
    out = out.replace(pattern, (m) =>
      m.includes('://') ? m.replace(/\/\/[^@]+@/, `//${REDACTED}@`) : REDACTED,
    );
  }
  return out;
}
