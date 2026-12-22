/**
 * What to paste into Claude Code to start a review. Plain words work in every Claude Code
 * window; the /mcp__linkmap__review_links slash command only works in the terminal.
 */
export function reviewRequest(workspaceName?: string): string {
  const where = workspaceName ? ` in the LinkMap workspace "${workspaceName}"` : '';
  return [
    `Use the linkmap MCP tools to review the uncertain links${where}.`,
    'Call uncertain_links, read the code behind each call with read_file,',
    'and record your pick for each one with suggest_link, including the likely links that only need a check.',
    'Do not change any files.',
    'If uncertain_links says there is nothing to check while LinkMap still lists links to review,',
    'tell me to reconnect the linkmap server with /mcp, because it is running an older version.',
  ].join(' ');
}
