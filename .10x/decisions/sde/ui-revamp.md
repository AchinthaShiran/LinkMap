# SDE: ui-revamp

Built: ui.css token layer (light/dark via data-theme, system default, toggle in sidebar); Sidebar; CommandMenu (Ctrl K); ReviewQueue (one link at a time, keys 1-9/C/R/A/J/K); TraceView; SetupGuide (first run); Home cards; settings with Claude Code and model tracks; daemon GET/POST /assistant/claude-code (claude mcp get/add --scope user); ?view= deep link.
Debt: theme.css still holds older rules under ui.css overrides; merge the two later. No UI unit tests; checked by screenshots.
