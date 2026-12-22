import type { GraphRepository } from '@linkmap/domain';
import { anchorStates, staleness } from './anchors.js';
import type { Note, NoteKind, NoteStore } from './types.js';

/** Kinds that change how an agent should work, offered before the rest. */
const FIRST: readonly NoteKind[] = ['convention', 'gotcha', 'decision'];

export interface BriefOptions {
  /** Most items to list. */
  limit?: number;
  /** Rough cap on the text, so it fits easily in an agent's context. */
  maxChars?: number;
  /** For flagging items whose code changed. */
  repo?: GraphRepository;
}

/**
 * A short digest of a workspace's memory for the start of a session: pinned items, then
 * conventions, gotchas and decisions, then the most recent rest. Empty when nothing is saved.
 */
export function memoryBrief(store: NoteStore, options: BriefOptions = {}): string {
  const limit = options.limit ?? 15;
  const maxChars = options.maxChars ?? 4000;
  const all = store.list({ limit: 500 });
  if (all.length === 0) return '';
  const rank = (n: Note) =>
    n.pinned ? 0 : FIRST.includes(n.kind) ? 1 + FIRST.indexOf(n.kind) / 10 : 2;
  const chosen = [...all]
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);

  const lines: string[] = [];
  let used = 0;
  for (const n of chosen) {
    const gist = n.body.replace(/\s+/g, ' ').trim();
    const stale = options.repo ? staleness(anchorStates(n, options.repo)) : undefined;
    const line = `- [${n.kind}${n.pinned ? ', pinned' : ''}] ${n.title}${gist ? `: ${gist.length > 220 ? `${gist.slice(0, 220)}…` : gist}` : ''} (id ${n.id})${stale ? ` ${stale}` : ''}`;
    if (used + line.length > maxChars && lines.length) break;
    lines.push(line);
    used += line.length;
  }
  const more = all.length - lines.length;
  return [...lines, more > 0 ? `…and ${more} more. Search them with recall.` : '']
    .filter(Boolean)
    .join('\n');
}
