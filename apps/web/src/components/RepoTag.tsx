import type { Project } from '@linkmap/api-contract';
import type { CSSProperties } from 'react';
import { lineColour } from '../format';

/** A small tag naming a repository, with its map colour. */
export function RepoTag({ id, projects }: { id: string; projects: readonly Project[] }) {
  return (
    <span className="repo-tag" style={{ '--repo': lineColour(id, projects) } as CSSProperties}>
      {projects.find((p) => p.id === id)?.name ?? 'unknown repository'}
    </span>
  );
}
