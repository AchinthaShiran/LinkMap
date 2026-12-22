# LinkMap: Technical Plan

Status: Draft v1 · 2026-12-22
Source: [product_description.md](product_description.md)

This document describes how to build LinkMap: the architecture, the main technology choices and why they were made, the data model, the analysis pipeline, the pluggable AI provider layer, and a delivery plan that follows the product roadmap.

---

## 1. Guiding constraints

These come straight from the product description. Each one shapes a decision later in this plan.

| Constraint | Consequence for the design |
|---|---|
| Local-first, no mandatory account, no telemetry by default | Single-process local server, embedded database, no cloud dependency on the critical path. |
| Cross-repository by design | The graph is per *workspace*, not per repo. Linking happens in a separate stage after per-repo extraction. |
| Trust over assumptions | Every edge carries evidence and a confidence class. Linking emits candidates, never silent guesses. |
| Continuously updated | Incremental, content-hash-based indexing with a file watcher. |
| Useful for humans and AI | One query layer serves the web UI, CLI, HTTP API and MCP server. |
| Open source, community extensible | A stable plugin SDK for languages and frameworks. Contributors write extractors, not core code. |
| AI is optional | Nothing in Phases 1 to 3 requires an LLM. AI sits behind a port with swappable adapters. |

---

## 2. High-level architecture

```
                ┌──────────────────────────────────────────────────────────────┐
  Clients       │ Web UI (React)  Desktop (Tauri)  CLI  MCP server  VS Code ext │
                └───────────────┬──────────────────────────────┬───────────────┘
                                │ HTTP/JSON + SSE               │ stdio / HTTP
                ┌───────────────▼──────────────────────────────▼───────────────┐
  Application   │                 linkmapd  (local daemon, Fastify)             │
                │  Workspace svc · Query svc · Impact svc · Search svc · AI svc │
                └──────┬───────────────┬────────────────┬──────────────┬───────┘
                       │               │                │              │
                ┌──────▼─────┐  ┌──────▼──────┐  ┌──────▼──────┐ ┌─────▼────────┐
  Domain        │ Indexer    │  │ Linker      │  │ Graph engine │ │ AI port      │
                │ (extract)  │  │ (resolve)   │  │ (traverse)   │ │ LLM + Embed  │
                └──────┬─────┘  └──────┬──────┘  └──────┬──────┘ └─────┬────────┘
                       │  Plugins       │                │              │ adapters
                ┌──────▼────────────────▼────────────────▼─────┐  ┌─────▼────────┐
  Infra         │ SQLite (graph + FTS5 + sqlite-vec) per wksp   │  │ Anthropic    │
                │ tree-sitter · git (libgit2/CLI) · chokidar    │  │ Vertex AI    │
                └───────────────────────────────────────────────┘  │ Ollama       │
                                                                   └──────────────┘
```

The core is a hexagonal (ports and adapters) design. Domain packages depend only on interfaces. Storage, git, parsers and AI providers are adapters wired at startup. That is what makes providers swappable and keeps the core testable without a database or network.

---

## 3. Technology choices

| Area | Choice | Why | Rejected alternative |
|---|---|---|---|
| Language | **TypeScript** (Node 22 LTS), strict mode | One language across core, server, UI, CLI, MCP and VS Code extension. Largest contributor pool for an OSS dev tool. | Rust core: faster, but doubles the toolchain and slows contributors. Revisit for hot paths only (see §13). |
| Monorepo | pnpm workspaces + Turborepo | Fast installs, task caching, clear package boundaries. | Nx: heavier than needed. |
| Parsing | **tree-sitter** (native Node bindings, WASM fallback) | Incremental, error-tolerant, 40+ grammars, uniform query language (`.scm`). | Language servers: accurate but slow to boot and hard to run for 20 repos at once. Used later as an optional precision upgrade. |
| Type-aware TS/JS resolution | TypeScript compiler API, on demand | Needed to resolve imports, path aliases and call targets precisely. | — |
| Java | tree-sitter-java plus Spring annotation queries | Enough for Phase 1 endpoint discovery. | Full javac model: too heavy. |
| Storage | **SQLite** via `better-sqlite3`, one file per workspace | Embedded, zero-ops, transactional, portable (export = copy file). WAL mode for concurrent reads. | Neo4j / Memgraph: needs a server, contradicts local-first. Kùzu: promising embedded graph DB, kept as an option behind the repository port. |
| Full-text search | SQLite FTS5 | Built in, fast, supports ranking. | Tantivy / Meilisearch: extra process. |
| Vector search | `sqlite-vec` extension | Same file, no extra service. | LanceDB: fine, but another storage engine. |
| Graph algorithms | In-memory `graphology` loaded from SQLite on demand, plus recursive CTEs for bounded traversals | Cycles, centrality and shortest paths are a few lines with graphology. | — |
| Server | Fastify + Zod + `fastify-type-provider-zod`, OpenAPI generated from schemas | Fast, typed, OpenAPI for third-party tools. | tRPC: great inside the monorepo but not a public HTTP API. |
| Realtime | Server-Sent Events | Index progress, graph updates. One-way is enough. | WebSockets: unnecessary. |
| Web UI | React 19 + Vite + TanStack Router + TanStack Query + Zustand | Mature, typed, good DX. | — |
| Graph rendering | **Sigma.js** (WebGL) for system/large views, **React Flow** for journeys and small detailed views, **ELK.js** layout in a Web Worker | Sigma handles 50k+ nodes. React Flow gives rich node components where counts are small. | Cytoscape: slower at scale. |
| Styling | Tailwind CSS + Radix primitives, design tokens | Accessible primitives, consistent theming. Visual direction set with the frontend-design skill (§11). | — |
| Desktop | **Tauri 2** wrapping the web UI, daemon as a sidecar binary (Node SEA) | Small bundles, native keychain access. | Electron: 10x size. |
| CLI | `citty` or `commander`, packaged with the daemon | Shares the core packages directly. | — |
| MCP | `@modelcontextprotocol/sdk`, stdio and streamable HTTP transports | Standard. | — |
| Secrets | OS keychain via `@napi-rs/keyring` | Never write API keys to disk in plaintext. | `.env` files. |
| Tests | Vitest, Playwright (UI), golden-graph fixtures | Fast, ESM-native. | Jest. |
| Lint/format | Biome, `tsc --noEmit`, dependency-cruiser for layer rules | One fast tool; enforced architecture boundaries. | — |

---

## 4. Repository layout

```
linkmap/
├─ apps/
│  ├─ daemon/            # linkmapd: Fastify server, composition root, DI wiring
│  ├─ web/               # React UI
│  ├─ desktop/           # Tauri shell
│  ├─ cli/               # linkmap CLI
│  ├─ mcp/               # MCP server (stdio + HTTP)
│  └─ vscode/            # Phase 5
├─ packages/
│  ├─ domain/            # Entities, value objects, ports (interfaces). Zero deps.
│  ├─ graph-store/       # SQLite adapter for GraphRepository, migrations
│  ├─ indexer/           # Scan, hash, parse, run extractors, write facts
│  ├─ linker/            # Cross-file and cross-repo resolution, candidate scoring
│  ├─ graph-engine/      # Traversal, impact, path finding, health metrics
│  ├─ search/            # FTS + vector + graph re-ranking
│  ├─ ai-core/           # LLM/Embedding ports, registry, tool loop, prompts
│  ├─ ai-provider-anthropic/
│  ├─ ai-provider-vertex/
│  ├─ ai-provider-ollama/
│  ├─ plugin-sdk/        # Public API for extractor plugins (semver-stable)
│  ├─ plugins/
│  │  ├─ lang-typescript/  lang-java/  lang-python/
│  │  ├─ fw-react/  fw-express/  fw-nestjs/  fw-spring/  fw-fastapi/  fw-django/
│  │  ├─ contract-openapi/  contract-graphql/  contract-protobuf/
│  │  └─ msg-kafka/  msg-rabbitmq/  db-sql/  db-prisma/  db-typeorm/  db-jpa/
│  ├─ api-contract/      # Zod schemas shared by daemon and clients, OpenAPI export
│  └─ ui-kit/            # Design tokens and shared components
├─ fixtures/             # Sample multi-repo systems + expected graphs (accuracy benchmark)
└─ docs/
   └─ adr/               # Architecture Decision Records
```

Dependency rule, enforced in CI by dependency-cruiser: `apps → packages`, `adapters → domain`, `domain → nothing`. Plugins import only `plugin-sdk`.

---

## 5. Domain model

### 5.1 Core entities

- **Workspace**: id, name, settings, list of Projects, AI provider config reference.
- **Project**: a repo or folder. Root path or git URL, detected types (e.g. `react-app`, `spring-service`), owner, domain/group tags.
- **Node**: anything addressable in the graph.
- **Edge**: a typed, directed relationship between two nodes, with evidence.
- **Evidence**: why an edge exists.
- **Snapshot**: an immutable, versioned capture of the graph at a commit/branch.

### 5.2 Node kinds

`workspace · project · module · file · class · function · component (UI) · route (UI) · endpoint · operation (GraphQL/gRPC) · schema_type · database · table · column · topic · queue · event · library · external_service · config_key · test · journey`

Every node has a **stable id** derived from its natural key, not an autoincrement:
`sha1(project_id + kind + qualified_name [+ signature])`.
Stable ids let snapshots be diffed and let user annotations survive re-indexing.

### 5.3 Edge kinds

`contains · imports · calls · renders · http_calls · implements_endpoint · graphql_queries · resolves · grpc_calls · publishes · consumes · reads · writes · maps_to (ORM→table) · depends_on (package) · configures · tests · part_of_journey`

### 5.4 Confidence and evidence

Directly from §4.4 of the product spec:

```ts
type Confidence = 'confirmed' | 'detected' | 'observed' | 'inferred' | 'unresolved';

interface Evidence {
  id: string;
  edgeId: string;
  source: 'static' | 'contract' | 'manual' | 'runtime' | 'ai';
  extractor: string;            // e.g. "fw-react/fetch-call@1.2.0"
  location?: { projectId: string; path: string; startLine: number; endLine: number };
  snippet?: string;             // short, never secrets
  score: number;                // 0..1 from the linker
  rationale: string;            // human-readable "matched GET /orders/{id} by path template"
  observedAt: string;           // last verified
  commit?: string;
}
```

An edge's confidence is computed from its strongest evidence. A user confirmation (`manual`) always wins; a user rejection is stored as a tombstone so re-indexing does not resurrect it.

### 5.5 SQLite schema (core tables)

```sql
CREATE TABLE node (
  id TEXT PRIMARY KEY, workspace_id TEXT, project_id TEXT, kind TEXT, name TEXT,
  qualified_name TEXT, path TEXT, start_line INT, end_line INT, lang TEXT,
  props JSON, content_hash TEXT, snapshot_id TEXT, updated_at TEXT
);
CREATE INDEX node_kind ON node(workspace_id, kind);
CREATE INDEX node_path ON node(project_id, path);

CREATE TABLE edge (
  id TEXT PRIMARY KEY, workspace_id TEXT, src TEXT, dst TEXT, kind TEXT,
  confidence TEXT, props JSON, snapshot_id TEXT, updated_at TEXT
);
CREATE INDEX edge_src ON edge(src, kind);
CREATE INDEX edge_dst ON edge(dst, kind);

CREATE TABLE evidence (...);                 -- §5.4
CREATE TABLE unresolved_ref (...);            -- dangling references awaiting a target
CREATE TABLE link_candidate (...);            -- ranked possible targets for review
CREATE TABLE annotation (...);                -- notes, ADRs, ownership; keyed by stable node/edge id
CREATE TABLE rule (...);                      -- architecture rules (Phase 2)
CREATE TABLE file_state (project_id, path, content_hash, indexed_at, extractor_versions JSON);
CREATE TABLE snapshot (id, workspace_id, label, git_refs JSON, created_at);
CREATE VIRTUAL TABLE node_fts USING fts5(name, qualified_name, path, doc, content='');
CREATE VIRTUAL TABLE node_vec USING vec0(embedding float[768]);
```

Migrations are versioned SQL files run at daemon start. Schema version is stored in `PRAGMA user_version`.

---

## 6. Analysis pipeline

The pipeline runs in four stages. Stages 1 and 2 are per file and parallel; stage 3 is per workspace.

```
 Discover ─► Extract (per file, parallel) ─► Link (per workspace) ─► Enrich (optional)
```

### 6.1 Discover

- Walk each project respecting `.gitignore` and a `linkmap.yaml` include/exclude list.
- Detect project type from manifests: `package.json` (react, next, express, nestjs), `pom.xml`/`build.gradle` (spring-boot), `pyproject.toml` (fastapi, django), `Dockerfile`, `docker-compose.yml`, k8s manifests.
- Each detected type activates a set of plugins.
- Workspace access is restricted to configured roots. Paths are canonicalized and checked against the allowlist before every read (spec §7).

### 6.2 Extract

Each file is hashed (xxhash). If the hash and extractor versions match `file_state`, skip it. Otherwise:

1. Parse with tree-sitter.
2. Run every active plugin's extractors on the tree. Extractors emit **facts**, not edges:
   - `Declares { node }` – a function, class, endpoint, table, topic...
   - `References { from, kind, target: Unresolved }` – e.g. "`fetch('/api/orders/' + id)` in `CheckoutPage`".
3. Facts for the file replace the previous facts for that file in one transaction.

Work runs in a `worker_threads` pool (size = cores − 1). Parsing is CPU-bound; this is the main throughput lever.

Example extractors for Phase 1:

| Plugin | Emits |
|---|---|
| lang-typescript | modules, imports, functions, classes, call sites (intra-repo resolved via TS compiler API) |
| fw-react | components, `renders`, routes (react-router, Next.js app/pages dirs) |
| fw-react (http) | `http_calls` references from `fetch`, `axios`, generated clients, React Query hooks; URL templates reconstructed from string concatenation, template literals and constants |
| fw-express / fw-nestjs | endpoints from `app.get(...)`, routers with mount prefixes, Nest decorators |
| fw-spring | endpoints from `@RestController`, `@RequestMapping`, `@GetMapping`..., with class-level prefixes |
| contract-openapi | endpoints and schemas from OpenAPI/Swagger files, marked `confirmed` |

Extractors are mostly declarative tree-sitter queries (`.scm`) plus small TS functions for things queries cannot express (string constant folding, prefix composition).

### 6.3 Link

The linker turns unresolved references into edges. This is the heart of cross-repository discovery.

1. **Normalize** both sides. HTTP: method + path template, with params collapsed (`/orders/{id}`, `/orders/:id`, `/orders/${x}` → `/orders/{}`), base URL stripped using config/env hints (`VITE_API_URL`, `axios.create({ baseURL })`, gateway rewrites).
2. **Index** declarations by normalized key in a per-kind lookup (trie for paths).
3. **Score** candidates. Features include exact vs. pattern match, method match, project-level hints (frontend's configured backend, docker-compose links, env vars pointing to a service host), contract presence, and name similarity. A small weighted model produces `score ∈ [0,1]`; weights are tuned against the fixture benchmark.
4. **Decide**:
   - one candidate ≥ 0.9 and contract-backed → `confirmed`
   - one candidate ≥ 0.75 → `detected`
   - several close candidates or best in 0.4–0.75 → `inferred`, others saved in `link_candidate` for review
   - nothing ≥ 0.4 → `unresolved`, shown in the review queue
5. **Apply user decisions**: confirmations and rejections from `annotation` override the scorer.

The same pipeline handles GraphQL (operation name + field path), gRPC (`package.Service/Method`), messaging (topic name, resolved through config), database (table name through ORM mapping or raw SQL parsing with `node-sql-parser`), and shared libraries (package name + version from lockfiles).

Linking is incremental: when a file's facts change, only references whose normalized keys touch the changed declarations are re-linked.

### 6.4 Enrich (optional)

- **Embeddings** for search: one short text per node (name, signature, doc comment, path, neighbors' names). Requires an embedding provider (§8).
- **AI summaries** for projects, modules and endpoints, cached by content hash.
- **Runtime** (Phase 4): OpenTelemetry trace import maps `http.route`, `rpc.method`, `messaging.destination`, `db.sql.table` span attributes onto existing nodes and adds `observed` evidence with call counts.

### 6.5 Incremental updates

- `chokidar` watches project roots, debounced at 300 ms, batches events.
- Git branch switches are detected through `.git/HEAD` changes and trigger a diff-based re-index (`git diff --name-only old..new`).
- Target: a single-file save reflects in the graph in under 1 second for a 500k-LOC workspace.

---

## 7. Query layer and graph engine

All clients go through one `GraphQueryService`. No client reads SQLite directly.

Core operations:

| Operation | Implementation |
|---|---|
| `getNode`, `neighbors(id, kinds, direction, depth)` | Indexed SQL; recursive CTE with depth cap |
| `upstream(id)` / `downstream(id)` | Recursive CTE filtered by edge kinds that imply dependency; results grouped by project and kind |
| `path(a, b)` | Bidirectional BFS in graphology, k-shortest paths for alternatives |
| `aggregate(level)` | Collapse nodes to System / Application / Module / Code levels (spec §5.2) by rolling edges up the `contains` tree; cached per snapshot |
| `impact(changeSet)` | Map changed lines → nodes (by file + line range) → upstream closure → classify by min confidence along path: confirmed / likely / possible (spec §4.7) |
| `relatedTests(nodeIds)` | `tests` edges plus upstream traversal that stops at test nodes |
| `health()` | Tarjan SCC for cycles, in/out degree and betweenness for hotspots, zero-in-degree endpoints/functions for unused, rule violations |
| `diff(snapA, snapB)` | Set difference on stable node/edge ids |

Large results are paginated and streamed. The UI never asks for "the whole graph"; it asks for an aggregated level and expands on demand.

---

## 8. AI provider layer (pluggable)

### 8.1 Requirements

- Users choose **Anthropic (Claude)**, **Google Cloud Vertex AI**, or **Ollama** (local). Switching is a settings change, not a code change.
- No provider types leak outside the adapter package.
- Chat and embeddings are separate concerns. A user can run chat on Claude and embeddings on Ollama.
- AI is off by default. Nothing else in the product breaks without it.

### 8.2 Ports

```ts
// packages/ai-core/src/ports.ts
export interface LLMProvider {
  readonly id: string;                     // "anthropic" | "vertex" | "ollama" | plugin id
  capabilities(): Promise<LLMCapabilities>; // tools, streaming, vision, maxContext, models
  chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatEvent>;
  healthCheck(): Promise<HealthResult>;
}

export interface EmbeddingProvider {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: string[], signal?: AbortSignal): Promise<Float32Array[]>;
}

export interface ChatRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];                 // provider-neutral
  tools?: ToolDefinition[];                // JSON Schema, provider-neutral
  maxTokens?: number;
  temperature?: number;
}

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'usage'; inputTokens: number; outputTokens: number }
  | { type: 'done'; stopReason: 'end' | 'tool_use' | 'max_tokens' | 'error' };
```

Each adapter maps the neutral types to its SDK and back. The tool-use loop, prompts, retries and context assembly live in `ai-core` and are written once.

### 8.3 Adapters

| Adapter | SDK / transport | Auth | Notes |
|---|---|---|---|
| `ai-provider-anthropic` | `@anthropic-ai/sdk` | Anthropic API key from the Claude Console, stored in OS keychain | Supports prompt caching for the large, stable workspace-summary system prompt. Default models configurable; suggest the current Claude Sonnet for chat and Haiku for cheap summarization. |
| `ai-provider-vertex` | `@anthropic-ai/vertex-sdk` for Claude on Vertex; `@google/genai` for Gemini models | Google Application Default Credentials (`gcloud auth application-default login`) or a service-account file; project id + region in settings | One adapter, model family chosen by model id. Gemini/Vertex text-embedding models provide embeddings. |
| `ai-provider-ollama` | HTTP to `http://localhost:11434` (`/api/chat`, `/api/embed`) | None (local) | Fully offline. Tool calling is capability-checked per model; if a model lacks tool support, the assistant falls back to a retrieval-only mode (context pre-assembled, no tool loop). Embeddings via `nomic-embed-text` or similar. |

A note on "connect your Claude account": Anthropic's API is accessed with an API key (or through Vertex / Bedrock). Consumer Claude.ai subscriptions are not meant to be used as a backend by third-party apps, so the onboarding flow asks for an Anthropic API key and links to the Console. If Anthropic offers an approved OAuth flow for third-party apps later, it slots in as another auth strategy inside the same adapter without touching anything else.

Anthropic has no embeddings endpoint, so a Claude-only user gets a **built-in local embedding fallback** (`transformers.js` running a small ONNX model such as `bge-small`) to keep semantic search working without a second provider.

### 8.4 Registry and configuration

```yaml
# ~/.linkmap/config.yaml (secrets are NOT here; they are in the OS keychain)
ai:
  enabled: true
  chat:
    provider: anthropic          # anthropic | vertex | ollama
    model: claude-sonnet-5-5
  embeddings:
    provider: ollama
    model: nomic-embed-text
  providers:
    anthropic: { secretRef: "keychain:linkmap/anthropic" }
    vertex:    { projectId: my-gcp-project, region: us-east5, credentials: adc }
    ollama:    { baseUrl: http://localhost:11434 }
  limits:
    maxSpendUsdPerDay: 5
    sendSourceSnippets: false     # privacy: graph metadata only unless enabled
```

```ts
// ai-core/src/registry.ts
const registry = new ProviderRegistry()
  .register('anthropic', (cfg, secrets) => new AnthropicProvider(cfg, secrets))
  .register('vertex',    (cfg, secrets) => new VertexProvider(cfg, secrets))
  .register('ollama',    (cfg)          => new OllamaProvider(cfg));
```

- Providers are constructed lazily and rebuilt when config changes (no restart).
- Third-party providers (OpenAI-compatible, Bedrock, etc.) register through the plugin SDK using the same factory signature.
- A **shared contract test suite** (`ai-core/test/provider-contract.ts`) runs against every adapter: streaming, tool calls, abort, error mapping, usage reporting. Recorded fixtures keep CI offline; a nightly job runs against live endpoints with real keys.
- Errors are mapped to a small neutral set: `auth`, `rate_limited`, `context_too_long`, `unavailable`, `invalid_request`. Retries with jittered backoff for `rate_limited` and `unavailable` only.

### 8.5 How the assistant uses the graph

The assistant is a tool-using agent whose tools are the same operations the MCP server exposes:

`search_components · get_component · neighbors · upstream · downstream · trace_path · impact_report · related_tests · get_journey · read_source_snippet (gated)`

Every answer cites node ids and evidence, which the UI renders as clickable chips. If a claim has no supporting tool result, the system prompt instructs the model to say so. Source snippets are only sent to a remote provider when the user has turned on `sendSourceSnippets`; with Ollama they are allowed by default because nothing leaves the machine.

---

## 9. Interfaces

### 9.1 Daemon (`linkmapd`)

- Binds to `127.0.0.1` only, random high port by default, written to `~/.linkmap/daemon.json`.
- Per-session bearer token generated at start, required on every request, so other local processes and malicious web pages cannot query it. Strict CORS (only the bundled UI origin), `Host` header check against DNS rebinding.
- Long jobs (index, link, embed, report) run through a small in-process job queue with progress over SSE and cancellation.

### 9.2 HTTP API

REST, versioned under `/api/v1`, schemas in `packages/api-contract` (Zod → OpenAPI 3.1). Main resources: `workspaces`, `projects`, `nodes`, `edges`, `evidence`, `candidates`, `search`, `impact`, `paths`, `journeys`, `snapshots`, `rules`, `ai/chat` (SSE), `jobs`.

### 9.3 CLI

```
linkmap init                       # create workspace in cwd or ~/.linkmap
linkmap add <path|git-url>         # add project
linkmap scan [--watch]             # index + link
linkmap search "checkout"
linkmap trace <from> <to>
linkmap impact --since main        # impact report for current diff
linkmap export --format mermaid|json|md [--redact]
linkmap serve                      # start daemon + open UI
linkmap mcp                        # run MCP server over stdio
```

The CLI embeds the core packages and runs without the daemon for CI use (`linkmap impact --since origin/main --format md` in a GitHub Action).

### 9.4 MCP server

Exposes the tool set from §8.5 plus resources (`linkmap://workspace/{id}/summary`, `linkmap://node/{id}`). Works with Claude Code, Claude Desktop, and any MCP client. Read-only by default.

### 9.5 Git hosting integration (Phase 2)

- A GitHub Action and a GitLab CI template that run `linkmap impact` against the PR diff and post a Markdown comment.
- Source stays in the CI runner. Cross-repo context comes from an **exported, redacted graph artifact** of the other repos (spec §4.1 "share architecture without sharing source"), pulled from a release asset or object storage the team controls.
- Architecture rules in `linkmap.rules.yaml`, evaluated with a small query DSL over the graph; each rule has `severity: warn | block`.

---

## 10. Web UI

### 10.1 Main screens

1. **Onboarding**: create workspace → add folders/repos → live scan progress → review suggested links → open explorer (spec §5.1). Target: first graph in under 3 minutes for two mid-size repos.
2. **Explorer**: canvas (Sigma/React Flow), level switcher (System / Application / Module / Code), filter panel (repo, language, edge kind, confidence), right-hand detail drawer with evidence and quick actions.
3. **Search**: command palette (⌘K) plus full results page with architectural context per hit.
4. **Review queue**: unresolved and inferred links with candidates side by side, one-key confirm/reject.
5. **Impact**: choose node or git range → grouped report (apps, services, consumers, tests, unresolved) with confidence badges; export to Markdown.
6. **Journeys**: ordered flow view, editable steps and notes.
7. **Health**: cycles, hotspots, unused, rule violations.
8. **Assistant**: chat panel docked to the explorer; answers highlight nodes on the canvas.
9. **Settings → AI providers**: pick provider, enter key or point to ADC, choose models, "Test connection" button that calls `healthCheck()`.

### 10.2 Rendering at scale

- Never render more than ~5k elements at once. Aggregation (§7) keeps system and application views small; code level is reached by expanding a selection.
- Layout runs in a Web Worker (ELK layered for flows, ForceAtlas2 for overviews) and is cached per view.
- Edge style encodes confidence: solid = confirmed/detected, dashed = inferred, dotted red = unresolved, animated = observed. Kind is encoded by color with a legend and a non-color cue (icon on hover) for accessibility.

### 10.3 Visual direction

Use the **frontend-design** skill before building the UI to set a deliberate visual language: a dense, calm "instrument panel" look suited to long investigation sessions, dark and light themes from the same tokens, a monospace accent for code identifiers, and color reserved for meaning (edge kinds, confidence, warnings). Avoid stock dashboard templates.

---

## 11. Engineering workflow and tooling

The plugins named in the request map onto the workflow like this:

| Tool | Where it is used |
|---|---|
| **superpowers: brainstorming** | Before each phase, to pin down open questions (§14) with the product owner. |
| **superpowers: writing-plans / executing-plans** | Turn each milestone in §12 into a task-level implementation plan under `docs/plans/`. |
| **superpowers: test-driven-development** | Extractors and the linker are written test-first against fixture repos. A failing golden-graph test comes before every new extractor. |
| **superpowers: systematic-debugging, verification-before-completion, requesting-code-review** | Standard gates before merging. |
| **frontend-design** | Visual language and component design for the web UI (§10.3). |
| **unslop** | Review pass on user-facing copy: docs, onboarding text, AI-generated documentation templates, README. |
| **claude-mem** | Keeps decisions, gotchas and progress across sessions; work-state lists track milestone tasks. |
| **graphify** (optional) | Dogfooding: compare its graph of the LinkMap repo with LinkMap's own output. |

Engineering practices:

- **ADRs** in `docs/adr/` for every hard-to-reverse choice (storage engine, parser, plugin API).
- **Conventional commits**, changesets for package versioning, plugin SDK follows strict semver.
- **CI** (GitHub Actions): typecheck, Biome, unit tests, dependency-cruiser layer check, fixture accuracy benchmark, Playwright smoke test, build of daemon binary for macOS/Linux/Windows.
- **Accuracy benchmark** as a first-class CI gate: each fixture system (e.g. React + Express, React + Spring, multi-service Kafka app) has a hand-labeled expected edge list. CI reports precision and recall per edge kind and fails on regression. This is the product's main success metric (spec §9) turned into a test.
- **Performance budget** checks on a large synthetic workspace: cold index time, incremental update latency, query p95.

### Testing pyramid

| Layer | What | Tool |
|---|---|---|
| Unit | Normalizers, scorers, query builders, prompt assembly | Vitest |
| Extractor | Small source snippet → expected facts | Vitest + inline fixtures |
| Golden graph | Fixture repos → expected edges, precision/recall | Vitest, custom reporter |
| Provider contract | Every AI adapter against the shared suite | Vitest + recorded HTTP |
| API | Daemon routes against an in-memory SQLite | Fastify `inject` |
| E2E | Onboarding, explore, impact flows | Playwright |

---

## 12. Delivery plan

Estimates assume a core team of 3 to 4 engineers. Each phase ends with its success criterion from the product spec as an acceptance test.

### Phase 0: Foundations (3 weeks)

- Monorepo, CI, lint, layer rules, ADR template.
- `domain` package: entities, ports.
- SQLite store with migrations; `GraphRepository` adapter.
- Plugin SDK v0 and the extractor test harness.
- First fixture system: React frontend + Express backend, labeled.

### Phase 1: Connected Architecture Explorer (10 to 12 weeks)

| Milestone | Scope |
|---|---|
| M1 Indexer | Discovery, hashing, worker pool, tree-sitter, `lang-typescript`, incremental `file_state` |
| M2 Endpoints and calls | `fw-express`, `fw-nestjs`, `fw-spring`, `fw-react` (components, routes, http calls), `contract-openapi` |
| M3 Linker | HTTP normalization, base-URL resolution, scoring, confidence, candidates, user overrides |
| M4 Daemon + API | Fastify server, auth token, jobs, SSE, OpenAPI |
| M5 Web UI v1 | Onboarding, explorer with levels, detail drawer with evidence, review queue, FTS search |
| M6 CLI + tracing | `init/add/scan/search/trace/export`, path finding |

Exit: a developer connects a realistic React app and a Spring or Node backend and follows a component to its backend handler with evidence. Benchmark: ≥ 90% precision, ≥ 80% recall on frontend→backend HTTP edges in fixtures.

### Phase 2: Change Impact Intelligence (8 weeks)

Upstream/downstream impact, git diff → node mapping, snapshots and branch diff, OpenAPI contract diff (breaking-change detection), related tests (Jest/Vitest/JUnit test discovery), rules engine, GitHub Action + GitLab template, redacted graph export/import.

### Phase 3: Expanded Ecosystem (10 to 12 weeks)

Python (FastAPI, Django), GraphQL, gRPC/protobuf, SQL and ORM (Prisma, TypeORM, JPA, SQLAlchemy, Django ORM), Kafka and RabbitMQ, shared library edges from lockfiles, config/env/docker-compose/k8s service discovery, journey mapping (seeded from a UI route, followed downstream across edges, then user-curated).

### Phase 4: AI and Runtime (8 weeks)

`ai-core` with all three adapters and the contract suite, provider settings UI, embeddings + hybrid search (BM25 + vector + graph proximity re-rank), assistant with tool loop and citations, MCP server, documentation generator (Markdown + Mermaid), OpenTelemetry import (OTLP JSON files and a local OTLP receiver).

The AI port can be pulled earlier if wanted. Because it is isolated, it can be built in parallel with Phase 2 or 3 by one engineer without blocking anything.

### Phase 5: Ecosystem (ongoing)

VS Code extension (reuses daemon + API, code lens "used by 3 frontends"), JetBrains plugin, plugin marketplace/registry, team sharing of annotations via a git-backed `linkmap/` folder, deployment topology from IaC.

---

## 13. Non-functional requirements

| Area | Target |
|---|---|
| Cold index | 1M LOC in under 5 minutes on an 8-core laptop |
| Incremental update | Under 1 s from file save to graph update (p95) |
| Query latency | Neighbors/search p95 under 100 ms; impact report under 2 s for 50k-node graphs |
| Memory | Daemon under 1.5 GB for 1M LOC |
| Storage | Under 200 MB SQLite per 1M LOC (without embeddings) |
| Reliability | Index crashes in one file never stop the run; errors are recorded per file and shown in UI |
| Portability | macOS, Linux, Windows (paths normalized, long-path safe) |

If profiling shows parsing or linking cannot meet these targets in Node, the extraction worker is the first candidate to move to Rust (napi-rs), behind the same fact-emitting interface. The plugin SDK stays TS.

---

## 14. Security and privacy

- Source never leaves the machine unless the user enables a remote AI provider **and** enables snippet sharing. The settings screen states exactly what is sent.
- Secret scanning on extracted strings and config values (gitleaks rule set): matches are replaced with `«redacted»` before storage. Env files are read for keys only, never values.
- Redacted export mode hashes paths and internal identifiers with a per-export salt.
- Daemon: loopback only, bearer token, origin and host checks, path allowlist, no shell execution from API input. Git operations use argument arrays, never string interpolation.
- Plugins run in-process in v1 with a permission manifest (file globs, no network). Third-party plugins from a registry run in a worker with a restricted API surface in Phase 5.
- No telemetry code path unless opted in; when opted in, it sends counts only and the payload is viewable in the UI.
- Threat model reviewed at the start of Phase 2 (CI integration) and Phase 4 (AI), using the security-engineer review.

---

## 15. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Dynamic URLs and runtime routing defeat static linking | Low recall, user distrust | Constant folding, config/env resolution, OpenAPI contracts, review queue, runtime evidence in Phase 4. Show unresolved honestly. |
| Graph too large to be useful | Users lost in hairballs | Aggregation levels, focused views around a selection, defaults that hide low-confidence edges. |
| Framework diversity explodes scope | Slow progress | Plugin SDK early, fixture-driven contribution guide, prioritise by user demand. |
| AI hallucinates relationships | Breaks "trust over assumptions" | AI evidence is always `inferred`, cited, and never auto-confirmed. |
| Provider API churn | Broken adapters | Thin adapters, contract tests, nightly live checks, pinned SDK versions. |
| Windows path and file-watching quirks | Bugs for a large user group | Windows in CI matrix from day one. |

---

## 16. Open questions

1. Desktop first or web first? This plan ships the local web UI first and wraps it in Tauri by end of Phase 1.
2. Licence: Apache-2.0 is recommended over MIT for its patent grant, which matters for a tool companies will run on proprietary code.
3. Should team sharing (Phase 5) stay purely git-backed, or is an optional self-hosted sync server in scope?
4. Which backend stack should the first fixture and demo use: Spring Boot or Node? Both are planned for Phase 1; the order decides who the first users are.
5. Budget controls for remote AI: per-day spend cap is planned; is per-workspace needed?
