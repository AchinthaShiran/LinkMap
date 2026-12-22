import { resolve } from 'node:path';
import { SettingsStore } from '@linkmap/assistant';
import { AuditLog, auditToolCall, hubSource, WorkspaceHub } from '@linkmap/daemon';
import { createLinkMapMcpServer } from '@linkmap/mcp-server';
import { workspaceIdFor } from '@linkmap/workspaces';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { findWorkspaceFolder, openWorkspace } from './workspace.js';

/**
 * Serves the MCP tools over stdin/stdout for agents such as Claude Code. Nothing else may be
 * written to stdout, so problems go to stderr. Edits follow the Assistant settings.
 */
export async function serveMcp(
  cwd: string,
  explicit: string | undefined,
  version: string,
): Promise<void> {
  let defaultWorkspace: string | undefined;
  const folder = explicit ? resolve(explicit) : findWorkspaceFolder(cwd);
  if (folder) {
    // Registers the workspace if it is not yet known, like `linkmap serve`.
    openWorkspace(cwd, explicit).close();
    defaultWorkspace = workspaceIdFor(folder);
  }
  const hub = new WorkspaceHub();
  const audit = new AuditLog(hub.registry.home);
  const server = createLinkMapMcpServer({
    onToolCall: (c) => auditToolCall(audit, c, c.client),
    source: hubSource(hub, new SettingsStore(hub.registry.home)),
    editMode: 'direct',
    version,
    ...(defaultWorkspace ? { defaultWorkspace } : {}),
  });
  const transport = new StdioServerTransport();
  transport.onclose = () => {
    hub.close();
    audit.close();
  };
  await server.connect(transport);
}
