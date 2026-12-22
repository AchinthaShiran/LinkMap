/**
 * Patterns for credentials that agents sometimes paste into notes. A match is replaced, so a
 * shared note never carries a usable secret. Conservative by design: it may miss secrets,
 * so notes are not a place for them, but it should not mangle ordinary text.
 */
const PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, // Anthropic / OpenAI style keys
  /\bAIza[0-9A-Za-z_-]{30,}/g, // Google API keys
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, // AWS access key ids
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g, // GitHub tokens
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/g, // Slack tokens
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWTs
  /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{20,}/gi,
  // key=value and "key": "value" where the key names a secret
  /\b((?:api[_-]?key|secret|password|passwd|token|access[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi,
  // credentials in URLs: scheme://user:pass@host
  /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi,
];

export function redactSecrets(text: string): string {
  let out = text;
  for (const re of PATTERNS) {
    out = out.replace(re, (match, prefix?: string) =>
      typeof prefix === 'string' && match.startsWith(prefix)
        ? `${prefix}[secret removed]${match.endsWith('@') ? '@' : ''}`
        : '[secret removed]',
    );
  }
  return out;
}
