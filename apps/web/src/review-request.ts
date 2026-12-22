/** What the review list holds, so the request names the same kinds the person sees. */
export interface ReviewMix {
  likely: number;
  unmatched: number;
  outside: number;
  hosts: string[];
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * What to paste into Claude Code to start a review. Plain words work in every Claude Code
 * window; the /mcp__linkmap__review_links slash command only works in the terminal.
 */
export function reviewRequest(workspaceName?: string, mix?: ReviewMix): string {
  const where = workspaceName ? ` in the LinkMap workspace "${workspaceName}"` : '';
  const stale =
    'If uncertain_links says there is nothing to check while LinkMap still lists these, tell me to reconnect the linkmap MCP server, because it is running an older version.';
  if (!mix) {
    return [
      `Use the linkmap MCP tools to review the uncertain links${where}.`,
      'Call uncertain_links, read the code behind each call with read_file,',
      'and record your pick for each one with suggest_link. Do not change any files.',
      stale,
    ].join(' ');
  }
  const asks: string[] = [];
  if (mix.likely > 0)
    asks.push(
      `check the ${n(mix.likely, 'likely link', 'likely links')}: read the code and confirm the matched endpoint, or pick the right one`,
    );
  if (mix.unmatched > 0)
    asks.push(
      `find the endpoint for the ${n(mix.unmatched, 'call', 'calls')} with no match, using search and read_file, or answer "none"`,
    );
  const parts: string[] = [];
  if (asks.length > 0) {
    parts.push(
      `Use the linkmap MCP tools${where}. Call uncertain_links, then ${asks.join('; and ')}.`,
      'Record each pick with suggest_link. Do not change any files.',
      stale,
    );
  }
  if (mix.outside > 0) {
    const hosts = mix.hosts.slice(0, 5).join(', ');
    parts.push(
      `${asks.length > 0 ? 'Also, ' : `In the LinkMap workspace "${workspaceName ?? ''}", `}LinkMap lists ${n(mix.outside, 'call', 'calls')} to outside services (${hosts}).`,
      'Use the linkmap tools (search, read_file) to tell me whether any of them really reach one of my own repositories. If none do, say so and I will ignore them in LinkMap. Do not change any files.',
    );
  }
  return parts.join(' ');
}
