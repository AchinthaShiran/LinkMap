/**
 * Lines for an agent's instructions file (CLAUDE.md, AGENTS.md, .github/copilot-instructions.md),
 * so agents without the LinkMap plugin's hooks still load and keep workspace memory.
 */
export const AGENT_INSTRUCTIONS = `## LinkMap memory

This repository is mapped by LinkMap, which keeps a shared memory for the workspace through its MCP server (linkmap).

- At the start of each task, call memory_brief and read what earlier sessions saved.
- Before changing an endpoint, function or component, call context_for with its name.
- When you learn something a later session should know (a decision and why, a convention, a gotcha, how something works), save it with remember, linked to the code with "about". Run recall first and use update_memory instead of saving a duplicate.
- Don't save progress notes, plans or secrets.
- Memory can be out of date: check it against the code before relying on it.`;

/** VS Code's MCP config (.vscode/mcp.json) uses "servers", not "mcpServers". */
export function vscodeMcpConfig(url: string, authorization: string): string {
  return JSON.stringify(
    { servers: { linkmap: { type: 'http', url, headers: { Authorization: authorization } } } },
    null,
    2,
  );
}
