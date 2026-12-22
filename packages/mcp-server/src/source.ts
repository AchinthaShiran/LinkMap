import type { GraphRepository, Project } from '@linkmap/domain';
import type { NoteStore } from '@linkmap/memory';

/** A workspace as the MCP tools see it. */
export interface WorkspaceInfo {
  id: string;
  name: string;
  path: string;
  missing: boolean;
}

/** Something the code connects to outside the workspace: a database, a web service, an API. */
export interface OutsideService {
  name: string;
  /** e.g. database, queue, ai, payments, api, unknown-api. */
  category?: string;
  hosts: string[];
  uses: { path: string; line: number; how: string; detail: string }[];
  /** For APIs whose code is not in the workspace: folders that may hold it. */
  suggestions?: { name: string; path: string; reasons: string[] }[];
}

/**
 * Where the tools get their data. The daemon and the CLI pass an adapter over their
 * WorkspaceHub, so this package does not depend on either of them.
 */
export interface WorkspaceSource {
  list(): WorkspaceInfo[];
  /** Throws when the workspace does not exist or its folder is gone. */
  open(id: string): { info: WorkspaceInfo; repo: GraphRepository };
  /** Whether agents may change files in this workspace's repositories. */
  allowEdits(id: string): boolean;
  /** Whether agents may record AI link suggestions for this workspace. */
  allowAiCheck?(id: string): boolean;
  /** The workspace's notes; tools for notes are offered only when this is set. */
  notes?(id: string): NoteStore;
  /** Whether agents may write notes here (reading is always allowed). Default: yes. */
  memoryWritable?(id: string): boolean;
  /** Databases, services and unknown APIs the workspace's code connects to. */
  services?(id: string): Promise<OutsideService[]>;
  /**
   * A link to this workspace in the running LinkMap web app, with the query (e.g.
   * "focus=<id>"); undefined when no LinkMap server is running.
   */
  webUrl?(workspaceId: string, query?: string): string | undefined;
}

export type { GraphRepository, Project };
