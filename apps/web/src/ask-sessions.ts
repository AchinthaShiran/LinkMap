/**
 * Ask conversations, kept per workspace in this browser's local storage. Each holds what the
 * chat shows (turns) and what the model needs to continue (history).
 */
export type StoredSession<Turn, Message> = {
  id: string;
  title: string;
  updated: number;
  turns: Turn[];
  history: Message[];
};

const LIMIT = 50;
const key = (workspace: string) => `linkmap.ask.${workspace}`;

export function loadSessions<T, M>(workspace: string): StoredSession<T, M>[] {
  try {
    const raw = localStorage.getItem(key(workspace));
    const list = raw ? (JSON.parse(raw) as StoredSession<T, M>[]) : [];
    return Array.isArray(list) ? list.sort((a, b) => b.updated - a.updated) : [];
  } catch {
    return [];
  }
}

/** Saves the newest sessions first; when storage is full, drops the oldest until it fits. */
export function saveSessions<T, M>(workspace: string, sessions: StoredSession<T, M>[]): void {
  let list = [...sessions].sort((a, b) => b.updated - a.updated).slice(0, LIMIT);
  while (list.length > 0) {
    try {
      localStorage.setItem(key(workspace), JSON.stringify(list));
      return;
    } catch {
      list = list.slice(0, -1);
    }
  }
  localStorage.removeItem(key(workspace));
}

/** A title from the first question: its first line, cut at a word near 60 characters. */
export function titleFrom(question: string): string {
  const line = question.trim().split('\n')[0] ?? '';
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60)}…`;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", or a date. */
export function when(time: number, now = Date.now()): string {
  const min = Math.round((now - time) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return 'yesterday';
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
