import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { z } from 'zod';
import type { WorkspaceSource } from './source.js';

/**
 * - `direct`: edit tools write files (outside clients approve edits in their own UI).
 * - `propose`: edit tools only check the edit and report it; the built-in chat shows it to the
 *   user, who applies it.
 */
export type EditMode = 'direct' | 'propose';

export interface ServerOptions {
  source: WorkspaceSource;
  /** Workspace used when a tool call names none. */
  defaultWorkspace?: string;
  editMode?: EditMode;
  version?: string;
  /** Told about every tool call, for an audit trail. Never sees the result text. */
  onToolCall?: (call: ToolCallRecord) => void;
}

export interface ToolCallRecord {
  tool: string;
  /** The MCP client's name, e.g. "claude-code", when it sent one. */
  client: string;
  readOnly: boolean;
  args: Record<string, unknown>;
  ok: boolean;
  error?: string;
}

/** Registers one tool; the run function returns the text the agent sees. */
export type ToolRegistrar = <S extends z.ZodRawShape>(
  name: string,
  config: { title: string; description: string; inputSchema: S; readOnly?: boolean },
  run: (args: z.infer<z.ZodObject<S>>) => string | Promise<string>,
) => unknown;

/** What every group of tools needs from the server being built. */
export interface ToolContext {
  server: McpServer;
  source: WorkspaceSource;
  options: ServerOptions;
  editMode: EditMode;
  /** The optional "workspace" argument most tools take. */
  workspaceArg: z.ZodOptional<z.ZodString>;
  /** Opens the workspace a call names, or the only/default one. */
  pick(wanted?: string): ReturnType<WorkspaceSource['open']>;
  /** A line linking to the LinkMap web app at this place, when it is running. */
  openLink(workspaceId: string, query?: string): string;
  tool: ToolRegistrar;
  /** Throws, with advice for the agent, when file changes are off for the workspace. */
  editsAllowed(workspaceId: string): void;
}
