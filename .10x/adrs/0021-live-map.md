# ADR-0021: The map updates itself when code changes

**Status:** Accepted
**Date:** 2026-12-22

## Context

Maps went stale until someone pressed Scan, so agents and people saw old links.

## Decision

`linkmap serve` runs a LiveWatcher. It calls `fs.watch(root, { recursive: true })` on each repository of each workspace and ignores the indexer's always-skipped folders (node_modules, .git, dist, ...). One second after changes stop, and at most five seconds into a burst, it runs the same incremental scan as the Scan button: only changed files are re-read, then the workspace is relinked. If a scan is already running, it waits and rescans after it. Every 10 s it re-syncs with the registry, and it refreshes immediately when projects are added or removed through the API. Open pages already refresh through the change stream. `GET /w/:id` reports `live` status, and the top bar shows a Live badge. Automatic scans that changed something are recorded in the audit trail as `scan.auto` by LinkMap.

## Alternatives

| Alternative          | Why not                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| Periodic full rescan | Slow on large repositories; up to a minute stale.                                 |
| chokidar             | Another dependency; Node's recursive watch now works on Windows, macOS and Linux. |
| Git hooks            | Miss unsaved branches and uncommitted work; need setup in every repository.       |

## Consequences

- Watching costs one OS watch per repository. Huge monorepos on Linux may hit inotify limits; the watcher drops a failing watch and retries on the next sync.
- `createServer` keeps watching off by default (tests); `startDaemon` turns it on.
