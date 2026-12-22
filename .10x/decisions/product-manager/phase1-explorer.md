# PM — phase1-explorer

**Goal (from roadmap Phase 1):** a developer connects a realistic frontend and backend and follows a path from a frontend component to its backend implementation, with evidence.

**Scope:** workspaces, multiple local repos, project detection, React + Node (Express) first, REST frontend->backend links, endpoint discovery, search, evidence, manual correction, basic tracing, CLI and local web UI.

**Out of scope for Phase 1:** Spring Boot (moved after Express, pending confirmation), AI, hosting, runtime data.

**User stories**

1. As a developer I add two repo folders to a workspace and run one scan.
2. I search "order" and see components, functions and endpoints across both repos.
3. I pick a component and see which endpoints it calls and which handlers serve them.
4. I see why each link exists (file, line, rationale, confidence).
5. I confirm or reject an inferred link; my choice survives re-scans.

**Success criteria:** fixture benchmark precision >= 90%, recall >= 80% on frontend->backend HTTP edges; first graph in under 3 minutes for two mid-size repos.
