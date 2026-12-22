import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { GraphNode, GraphRepository } from '@linkmap/domain';
import type { Note, NoteAnchor } from './types.js';

export interface AnchorState {
  anchor: NoteAnchor;
  node?: GraphNode;
  /** The node is no longer on the map (renamed, moved or deleted). */
  missing: boolean;
  /** The node's file changed after the note was last edited. */
  changed: boolean;
}

/** How a note's anchors look on the current map; a note with any problem may be out of date. */
export function anchorStates(note: Note, repo: GraphRepository): AnchorState[] {
  const edited = Date.parse(note.updatedAt);
  return note.anchors.map((anchor) => {
    const node = repo.getNode(anchor.nodeId);
    if (!node) return { anchor, missing: true, changed: false };
    let changed = false;
    const location = node.location;
    const project = location ? repo.getProject(location.projectId) : undefined;
    if (location && project) {
      try {
        changed = statSync(join(project.rootPath, location.path)).mtimeMs > edited + 1000;
      } catch {
        changed = true;
      }
    }
    return { anchor, node, missing: false, changed };
  });
}

/** One line for agents and the UI, or undefined when the note looks current. */
export function staleness(states: AnchorState[]): string | undefined {
  const missing = states.filter((s) => s.missing).map((s) => s.anchor.label ?? s.anchor.nodeId);
  const changed = states.filter((s) => s.changed).map((s) => s.node?.name ?? s.anchor.nodeId);
  const parts = [
    missing.length ? `no longer on the map: ${missing.join(', ')}` : '',
    changed.length ? `code changed since: ${changed.join(', ')}` : '',
  ].filter(Boolean);
  return parts.length ? `May be out of date (${parts.join('; ')}).` : undefined;
}
