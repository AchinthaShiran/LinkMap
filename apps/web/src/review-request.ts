/**
 * What to paste into Claude Code to start a review. Plain words work in every Claude Code
 * window; the /mcp__linkmap__review_links slash command only works in the terminal.
 */
export function reviewRequest(workspaceName?: string): string {
  const where = workspaceName ? ` in the LinkMap workspace "${workspaceName}"` : '';
  return [
    `Use the linkmap MCP tools to review the uncertain links${where}.`,
    'Call uncertain_links, read the code behind each call with read_file,',
    'and record your pick for each one with suggest_link. Do not change any files.',
  ].join(' ');
}
