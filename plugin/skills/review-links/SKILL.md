---

name: review-links
description: Review the links LinkMap is unsure about in a workspace and record a pick for each, without changing any files. Use when the user asks to review, check or settle uncertain, likely or unmatched links in LinkMap.
---

# Review LinkMap's uncertain links

Work through the review list with the LinkMap MCP tools. Do not change any files.

1. Call `uncertain_links` (pass `workspace` if the user named one). Each call has a kind:
   - **likely**: one endpoint matches but nobody confirmed it. Read the calling code and the endpoint, then confirm it or pick the right one.
   - **ambiguous**: several endpoints score alike. Decide which one the code really calls.
   - **unmatched**: no endpoint looks like it. Use `search` (try the last path segment, or "METHOD /path") and `read_file` to find the endpoint it reaches. If it is a third-party API or dead code, the answer is "none".
2. For each call, read the code around it with `read_file`: base URLs, helpers and constants decide where a request really goes.
3. Record each answer with `suggest_link`: the endpoint id (or `none`), a confidence (`high`, `medium`, `low`) and one sentence of reason that names the evidence.
4. When done, give the user a short summary: how many you confirmed, corrected, matched and marked none, and anything you could not decide.

Picks show in LinkMap's Review page as AI suggestions for the user to confirm; the user's own decisions always win.

If `uncertain_links` says it is turned off, tell the user to allow AI link checks for the workspace in LinkMap under AI and agents. If it says there is nothing to check while LinkMap still lists links, the agent is connected to an older LinkMap: ask the user to reconnect the linkmap server with /mcp.
