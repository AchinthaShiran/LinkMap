# ide-approvals

daemon.json holds the session key: owner-only (0600), removed on exit/Ctrl+C, ignored when its pid is gone; local loopback only. Approved edits are re-validated by prepareEdit (path containment, old text must match). Approval requests never bypass the allowEdits / AI-check settings.
