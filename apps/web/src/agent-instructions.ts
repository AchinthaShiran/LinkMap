import { AGENT_GUIDE } from '@linkmap/api-contract';

/**
 * Lines for an agent's instructions file (CLAUDE.md, AGENTS.md, .github/copilot-instructions.md).
 * The same text the MCP server sends as its instructions, for clients that ignore those.
 */
export const AGENT_INSTRUCTIONS = AGENT_GUIDE;

/** VS Code's MCP config (.vscode/mcp.json) uses "servers", not "mcpServers". */
export function vscodeMcpConfig(url: string, authorization: string): string {
  return JSON.stringify(
    { servers: { linkmap: { type: 'http', url, headers: { Authorization: authorization } } } },
    null,
    2,
  );
}
