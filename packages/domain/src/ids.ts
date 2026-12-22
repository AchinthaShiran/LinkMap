import { createHash } from 'node:crypto';

/**
 * Stable ids come from natural keys, so the same function gets the same id after
 * re-indexing. Annotations and user decisions survive because of this.
 */
export function stableId(...parts: string[]): string {
  return createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 20);
}

export function contentHash(content: string): string {
  return createHash('sha1').update(content).digest('hex');
}
