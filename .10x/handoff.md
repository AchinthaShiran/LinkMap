# Handoff

ai-link-check is merged (ADR-0011). Enable it in Assistant settings, AI link checks: pick a provider and model, set limits, allow a workspace. The review list then shows "Check with AI". Claude Code route: `claude mcp add linkmap -- node <repo>/dist/linkmap/linkmap.mjs mcp`, then ask it to review uncertain links (uncertain_links, suggest_link).

Next: a live run against a real model to tune the prompt and the token estimate.
