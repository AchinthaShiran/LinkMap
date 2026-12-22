import type { GraphRepository, Project } from '@linkmap/domain';

/** A workspace as the MCP tools see it. */
export interface WorkspaceInfo {
  id: string;
  name: string;
  path: string;
  missing: boolean;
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
  /**
   * A link to this workspace in the running LinkMap web app, with the query (e.g.
   * "focus=<id>"); undefined when no LinkMap server is running.
   */
  webUrl?(workspaceId: string, query?: string): string | undefined;
}

export type { GraphRepository, Project };
