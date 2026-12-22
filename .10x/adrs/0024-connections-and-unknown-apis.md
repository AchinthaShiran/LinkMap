# ADR-0024: Data stores, connections and APIs not in the workspace

**Status:** Accepted
**Date:** 2026-12-22
**Feature:** connections-memory
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Outside services covered only absolute-URL calls and SDK imports. Databases, caches and queues
are usually named in config files, not code. Calls to relative routes that no repository serves
(another team's API, a backend not yet added) sat in the review queue as broken links, with no
hint where the code lives.

## Decision

- One catalogue (`apps/daemon/src/catalogue.ts`) of known services with a `category` (database,
  cache, queue, search, storage, ai, payments, messaging, cloud, api) and the modules, hosts,
  URL schemes and container images that identify each one.
- `connections.ts` reads config files by name (.env*, compose, application.properties/yml,
  appsettings*.json, settings.py, schema.prisma, …) for connection URLs, compose images, Django
  engines and Prisma providers. User and password are dropped before anything is stored or shown.
  These appear as uses with `how: 'config'`.
- `unknown-apis.ts` groups unresolved, non-external HTTP calls by local port or route prefix when
  no endpoint in the workspace serves that prefix. Each group becomes an `ExternalService` with
  category `unknown-api` and up to three suggestions: sibling folders (of each project's parent
  and grandparent, max 30) that look like projects and are not in the workspace, scored by route
  text, port settings and name. Cached per repository change mark.
- The web Services page groups by category, leads with unknown APIs and offers "Add to
  workspace" per suggestion. The map colours data stores and unknown APIs apart from web services.
- MCP gains `outside_services` through an optional `WorkspaceSource.services` hook, so the MCP
  package stays independent of the daemon.

## Alternatives Considered

| Alternative                                     | Pros                    | Cons                                         | Why Not                                                                |
| ----------------------------------------------- | ----------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| Index connections in the indexer as graph nodes | Stored once, searchable | Schema change, per-language plugins, rescans | Config scanning is cheap and read-only at request time; can move later |
| Search the whole disk for the API's code        | Finds more              | Slow, reads unrelated private folders        | Neighbouring folders cover the common monorepo-of-repos layout         |
| Show unknown APIs only in Review                | No new UI               | No place to say where the code may be        | Review is about one call; this is about a missing repository           |

## Consequences

### Positive

- Databases and queues show on the map and to agents without extra setup.
- Missing repositories become a one-click fix.
### Negative

- Suggestions read nearby folders' source text (bounded: 400 files, 200 KB each); cached.
- Detection is pattern-based; unusual config formats are missed.
### Risks

- Credentials in URLs: stripped in `describe()`; tested.
- Suggestions point outside the workspace; only paths are returned, nothing is added without a click.

## Dependencies

- ADR-0015/0016 (outside services view and map nodes).
