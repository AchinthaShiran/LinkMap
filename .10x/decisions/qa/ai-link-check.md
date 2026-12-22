# QA: ai-link-check

Full suite 162/162, typecheck clean, packaged CLI smoke passing. Covered: selection rules, invented ids dropped, unchanged calls not re-asked, 'none' answers, human decision wins, per-run token and call caps, monthly budget, 403 when a workspace is not allowed, MCP review tools. Not covered: a live model call (no credentials used in tests).
