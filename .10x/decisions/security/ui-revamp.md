# Security: ui-revamp

POST /assistant/claude-code runs claude mcp remove/add with fixed arguments and this build's own path, behind the session token. A .cmd shim runs through a shell with quoted arguments; nothing from the request is used.
