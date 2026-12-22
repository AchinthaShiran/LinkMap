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

/**
 * A request to paste into any agent: it registers LinkMap as an MCP server for itself and
 * adds the usage guide to the instructions file it reads, so the user doesn't edit config by hand.
 */
export function setupPrompt(url: string, authorization: string): string {
  return `Set up the LinkMap MCP server for this project, then tell me what you changed.

1. Register an MCP server named "linkmap" in the config file you read (for example .vscode/mcp.json for VS Code Copilot, .mcp.json or "claude mcp add --scope user" for Claude Code, .cursor/mcp.json for Cursor). Use transport HTTP, URL ${url}, and the header Authorization: ${authorization}. Keep any servers already there. If the file is committed to git, warn me that it holds a key.
2. Add the instructions below to the instructions file you read (CLAUDE.md, AGENTS.md, or .github/copilot-instructions.md). Create the file if it doesn't exist. If a "## LinkMap" section is already there, replace it instead of adding a second one. Leave the rest of the file as it is.
3. Ask me to reload or restart you so the server connects, then call list_workspaces to check it works.

Instructions to add:

${AGENT_GUIDE}`;
}
