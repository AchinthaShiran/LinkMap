# UX review by persona — LinkMap web UI v0.1.0

**Date:** 2026-12-22
**Method:** walkthrough of the running app (packaged build) on a workspace with the shop sample plus a real system (SkillUp: React frontend + FastAPI backend). Screenshots: system map, focus on a component, route trace, review list. Each persona attempts their main task; findings are ranked by how often they block that task.

## Personas and tasks

| Persona                             | Situation                                             | Main task                                                   |
| ----------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| **Nadia, new joiner**               | Second week on a team with 4 repos she has never read | "Where is the Pay button's request handled on the backend?" |
| **Marco, senior / tech lead**       | About to change an endpoint's response shape          | "What breaks if I change `POST /api/orders`?"               |
| **Sam, map curator**                | Owns LinkMap for the team; wants the map trustworthy  | Clear "Links to check" down to zero                         |
| **Lena, first-time setup**          | Just installed LinkMap, has two separate products     | Add her repos and get a first map for each product          |
| **Tom, keyboard / low-vision user** | Uses 150% zoom and the keyboard                       | Search, open a node, read its evidence                      |

## Findings

### Blocking

1. **Systems mix together (Lena, Sam).** There is one workspace. Adding SkillUp repos to the shop workspace made the matcher guess a link from `skill-up` to the shop's `api` (dashed "1 requests"). There is no way to keep products apart in the UI. → _Workspaces, with a switcher and a home screen._
2. **Python backends are invisible (Lena, Nadia).** `skill-up-app-backend` (FastAPI) shows "no framework detected"; none of its endpoints exist, so all 8 of SkillUp's calls land in "Links to check" and Nadia's question has no answer. The UI does not say what "no framework detected" means or what is supported. → _FastAPI extractor; explain detection results._
3. **Unmatched calls can only be ignored (Sam).** For an unresolved call the only action is "Ignore this call". When Sam knows the right endpoint, he cannot link it from the UI (the CLI can). → _"Choose endpoint" with suggestions._

### Serious

4. **Adding a repo means typing an absolute path (Lena).** Placeholder `D:\code\my-service`, no browsing, no preview of what will be detected; the button stays grey with no explanation. → _Folder picker served by the local daemon, with detection preview._
5. **Map text is too small (Tom, Nadia).** Focus and route views render node labels around 9–10 px inside a mostly empty canvas; the graph does not zoom to fit its content. → _Fit to content on load, minimum label size, larger nodes._
6. **Scan gives no feedback (Lena, Sam).** "Scan again" shows nothing while running and no summary after: what changed, how many new links, files with syntax errors. → _Progress state and a result summary._
7. **Header numbers mean nothing to users (all).** "447 items, 789 links" counts internal nodes (files, contains edges). → _Replace with "Scanned 3 min ago" and per-workspace health on the home screen._
8. **Review list is one long column (Sam).** 9 items with the same "No endpoint matches" text; external services (analytics.example.com) mixed with real gaps; no grouping, no bulk action. → _Group by target host/prefix; "Ignore all calls to this host"; tabs Unmatched / Unsure._

### Minor

9. "1 requests" (plural bug) on system edges.
10. Sidebar order: navigation (Map, Links to check) sits under the repo list; on short screens it scrolls away.
11. Repositories in the sidebar are not clickable; Nadia expected clicking `api` to show its endpoints.
12. Impact (Marco) is a flat list; he wants it grouped by repository with a count and a way to copy it into a PR description.
13. A disconnected repo (no links) floats on the system map without explanation.

## What works and should stay

- Search with `/` and keyboard navigation; results show kind and path.
- Evidence under every link (file, line, snippet, reason) — Nadia and Sam both rely on it.
- Line styles for confidence (solid / dashed) with a legend.
- Colour per repository using a colour-blind-safe palette.
