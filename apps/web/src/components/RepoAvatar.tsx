import type { CSSProperties } from 'react';

/** Two letters for a repository: "skill-up-app-backend" gives "SB", "SpendWise" gives "SW". */
export function initials(name: string): string {
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[\s_\-.]+/)
    .filter(Boolean);
  const first = words[0]?.[0] ?? '?';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : (words[0]?.[1] ?? '');
  return (first + last).toUpperCase();
}

/** A small square badge in the repository's map colour. */
export function RepoAvatar(props: { name: string; colour: string; size?: 'small' | 'normal' }) {
  return (
    <span
      className={`repo-avatar ${props.size ?? 'normal'}`}
      style={{ '--repo': props.colour } as CSSProperties}
      aria-hidden="true"
    >
      {initials(props.name)}
    </span>
  );
}
