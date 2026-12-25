# LinkMap

Website: [linkmap.taprobanastudios.com](https://linkmap.taprobanastudios.com/) · npm: [@taprobana_studios/linkmap](https://www.npmjs.com/package/@taprobana_studios/linkmap)

LinkMap maps how your repositories connect. It reads your code and finds which frontend calls reach which backend endpoints and which handlers serve them, across separate repositories. Every link comes with its evidence: the file and line on both ends.

Everything runs on your computer. Your code is not uploaded anywhere unless you turn on an AI feature and choose a cloud model.

- **Map**: an overview of your repositories and the calls between them, plus a force-directed graph you can drag and expand.
- **Trace and impact**: the shortest path between two pieces of code, and everything that may break if you change one.
- **Review**: links LinkMap is unsure about, to confirm or reject. AI can make the first pass if you want it to.
- **Outside services**: what each repository connects to outside the workspace: databases, caches and queues, services such as Stripe or Vertex AI, and APIs whose code isn't in the workspace, with the folder that probably holds it.
- **Agents**: an MCP server, so Claude Code, Cursor, VS Code and other MCP clients can query the map.
- **Audit trail**: who did what (you, an agent, or LinkMap's AI), including every agent read and every AI token spent.

## Contents

- [What it supports](#what-it-supports)
- [Install](#install)
- [Quick start](#quick-start)
- [The web app](#the-web-app)
- [Command line](#command-line)
- [Reviewing uncertain links](#reviewing-uncertain-links)
- [AI assistant and providers](#ai-assistant-and-providers)
- [Workspace memory for agents](#workspace-memory-for-agents)
- [Connecting agents over MCP](#connecting-agents-over-mcp)
- [Security model](#security-model)
- [Where LinkMap keeps data](#where-linkmap-keeps-data)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Project layout](#project-layout)
- [Writing a plugin](#writing-a-plugin) ([full guide](docs/PLUGINS.md))
- [Contributing](#contributing)
- [License](#license)

## What it supports

| Side                   | Languages and frameworks                                                             |
| ---------------------- | ------------------------------------------------------------------------------------ |
| Web clients            | React with `fetch`, axios, or your own wrapper functions (TypeScript and JavaScript) |
| Mobile and JVM clients | Kotlin and Java with Retrofit, OkHttp, `HttpURLConnection` and Ktor                  |
| Servers                | Express (Node.js) and FastAPI (Python)                                               |

LinkMap resolves URLs built from constants, template strings, base URLs and helper functions. When the HTTP method is an argument, as in `request('POST', '/api/orders')`, LinkMap reads it at each call site. Calls to absolute URLs on other hosts appear as **outside services**, not as broken links. So do databases and queues named in connection settings (`.env`, `application.properties`, `appsettings.json`, compose files, Django settings, Prisma schemas; passwords are never read into the map), and calls to routes that no repository in the workspace serves.

LinkMap also keeps the docstring or doc comment written above each function, endpoint and component (JSDoc, Python docstrings, KDoc, Javadoc). It shows in the node's details, counts in search, and gives agents more context through `get_node`. Turn it off for a workspace in **Workspace settings**; the change applies from the next scan.

Each link has a confidence level:

- **Confirmed**: the call matches an endpoint exactly, or a person confirmed it.
- **Likely**: one endpoint matches well, but not exactly. Check it.
- **Not matched**: no endpoint fits yet.

## Install

You need **Node.js 22.13 or later**. LinkMap uses Node's built-in SQLite and a WebAssembly parser, so nothing is compiled during install.

Install it from npm ([`@taprobana_studios/linkmap`](https://www.npmjs.com/package/@taprobana_studios/linkmap)):

```sh
npm install -g @taprobana_studios/linkmap
linkmap --help
```

Or download the tarball from a [GitHub release](https://github.com/AchinthaShiran/LinkMap/releases) and run `npm install -g ./taprobana_studios-linkmap-<version>.tgz`.

To run from source instead, see [Development](#development).

## Quick start

1. Start LinkMap:

   ```sh
   linkmap serve
   ```

   It prints an address, `http://127.0.0.1:4820` by default. Open it in your browser.

2. **Create your account.** On first start you choose a username and a password of at least 10 characters. This protects the map, and the code LinkMap can read, from other software on your machine.

3. **Create a workspace** and add repositories by pasting their folder paths. A workspace is one system: links never cross between workspaces.

4. **Scan.** LinkMap indexes each repository and links them. The map then shows your repositories and the calls between them. Select a line to list every call behind it.

   After that, the map stays current on its own. While `linkmap serve` runs, it watches your repositories. A moment after you save a file, it re-reads the changed files and updates the links. Open pages refresh by themselves, and the top bar shows **Live**.

5. **Review** what LinkMap was unsure about (see [Reviewing uncertain links](#reviewing-uncertain-links)).

If you prefer the terminal, the same steps work from the command line:

```sh
cd ~/code                         # a folder that will hold the workspace
linkmap init --name shop          # creates .linkmap/ here
linkmap add ./web ./api           # add one or more repositories
linkmap scan                      # index and link them
linkmap show "POST /api/orders"   # what it calls, who calls it, and why
linkmap serve                     # open the map in the browser
```

## The web app

| Page                   | What it is for                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Map**                | Repositories and the calls between them. Click a node to centre on it, double-click to expand its neighbours, and switch between the layered map and the draggable graph. Filters, depth and direction are in the toolbar.                                                                                                       |
| **Review**             | Links waiting for a decision, with the calling code and the candidate endpoints. Keyboard: `C` link, `R` none, `J`/`K` move.                                                                                                                                                                                                     |
| **Trace**              | The route between two pieces of code, stop by stop.                                                                                                                                                                                                                                                                              |
| **Outside services**   | Databases, queues, external services, and APIs not in the workspace, grouped by kind. For an unknown API, add the suggested folder in one click.                                                                                                                                                                                 |
| **Approvals**          | Changes an agent asked to make when it could not ask you in its own chat.                                                                                                                                                                                                                                                        |
| **Workspace settings** | What agents and LinkMap's AI may do in this workspace (change files, check uncertain links, save to memory, the save reminder) and whether scans keep doc comments.                                                                                                                                                              |
| **Ask**                | The **Ask** button in the corner of every workspace view opens a chat about the workspace, answered from the map and the code with the file behind each answer. Switch between the models you have set up from its header. Earlier chats are kept per workspace in your browser: start a new one, reopen, rename or delete them. |
| **AI and agents**      | Claude Code and other agent connections, the model in LinkMap, and AI link check limits. Each section shows whether it is set up.                                                                                                                                                                                                |
| **Audit trail**        | Every sign-in, change, agent tool call and AI check, filterable by who and what.                                                                                                                                                                                                                                                 |
| **Account**            | Change your password, or sign out.                                                                                                                                                                                                                                                                                               |

To take a repository out of a workspace, point at it in the sidebar and press the bin icon. Its files on disk are not touched. The **Map key** in the corner explains each line and colour on the map.

Press `Ctrl K` (`⌘K` on macOS) anywhere to search or run a command. The **Back** button in the top bar, and your browser's back button, return to where you were before a drill-down. The app has light and dark themes.

## Command line

```
linkmap init [--name <name>]        Create a workspace in this folder
linkmap add <path> [<path> ...]     Add repositories or folders
linkmap scan                        Index projects and link them
linkmap projects                    List projects
linkmap search <text>               Find components, functions and endpoints
linkmap show <node>                 Dependencies, dependants and evidence
linkmap trace <from> <to>           Shortest dependency path between two nodes
linkmap impact <node>               Everything that could be affected by a change
linkmap review                      Unresolved and inferred links
linkmap link <reference-id> <node>  Confirm a link
linkmap reject <reference-id>       Reject a suggested link
linkmap workspaces                  List your workspaces
linkmap serve [--port <n>]          Open the web UI for all workspaces (default port 4820)
linkmap mcp                         Serve the map to AI agents over MCP (stdio)

-w, --workspace <dir>   Folder that contains .linkmap (default: search upward)
```

## Reviewing uncertain links

There are three ways to settle the links on the Review page. A decision a person makes always wins over an AI pick.

**By hand.** Pick the endpoint the call reaches, choose "None of these", or search for a different endpoint. For calls to an outside service, "Ignore every call to this host" clears them in one step.

**With LinkMap's AI check.** Turn on **AI may check uncertain links** in the workspace's **Workspace settings**. Under _AI and agents → AI link checks_, pick a provider and model and set the limits: calls per check, tokens per check, and tokens per month. The Review page then shows **Check with AI**. Only uncertain calls with candidate endpoints are sent, and the model may only choose among those candidates. Its picks appear as _Likely, marked AI_ for you to confirm.

**With your own coding agent.** Connect an agent (see [Connecting agents over MCP](#connecting-agents-over-mcp)), then press **Review with an agent** on the Review page. It copies a request written for what is in your list:

- for likely links, the agent confirms or corrects the match;
- for calls with no match, the agent searches the code for the endpoint, or answers "none";
- for calls to outside services, the agent checks whether any of them reach your own repositories.

The agent records its picks with `suggest_link`. They appear in the open Review page within a second. This route counts against your agent's plan, such as a Claude subscription, rather than an API key.

## AI assistant and providers

LinkMap's own AI features (Ask and AI link checks) work with:

| Provider         | Configure with                                                                  |
| ---------------- | ------------------------------------------------------------------------------- |
| Claude API       | `ANTHROPIC_API_KEY`, or **Sign in with Claude Console** (uses `ant auth login`) |
| Google Vertex AI | `ANTHROPIC_VERTEX_PROJECT_ID`, `CLOUD_ML_REGION` (`gemini-*` models run Gemini) |
| Ollama (local)   | `OLLAMA_HOST`                                                                   |

You can enter these values under _AI and agents_. LinkMap stores them in `~/.linkmap/secrets.json`, readable only by you, and never sends them back to the browser. An environment variable always takes precedence over a stored value.

AI features are off until you choose a provider. With Ollama, nothing leaves your machine.

The assistant can propose file edits, but only in workspaces whose **Workspace settings** allow file changes. Each edit is shown as a diff and written only when you apply it.

## Workspace memory for agents

An agent's context ends with its session. Each workspace keeps a memory that outlasts it: decisions and their reasons, conventions, gotchas, and summaries of investigations. Agents load it at the start of a task and before changing code, and save what they learn. You can read, write, pin, edit and forget entries on the **Memory** page.

- **Loaded at the start:** `memory_brief` returns pinned entries first, then conventions, gotchas and decisions, in a few thousand characters. The Claude Code plugin injects it when a session starts, and reminds Claude once to save what it learned before it stops after editing files. Other agents get the same brief from the `load_memory` prompt or the `linkmap://memory/{workspace}` resource.
- **Copilot and other agents:** _AI and agents → MCP_ has a config for VS Code (`.vscode/mcp.json`) and instructions to paste into `.github/copilot-instructions.md` or `AGENTS.md`, telling the agent when to load and save memory.

- **Linked to code:** a note can name the endpoints, components or files it is about. It then comes up when an agent works on that code or the code around it. When that code changes or leaves the map, the note is flagged as possibly out of date.
- **Search:** finding a note combines three signals. Full-text search matches exact names such as `OrderController` or `/api/orders`. Vector search matches similar wording. The code graph ranks notes about nearby code higher. The vectors come from a local embedder, so search works offline and with no AI provider set up.
- **Small results:** results give each note's title, a short excerpt and its id, so a recall doesn't fill the agent's context.
- **Control:** agents may write to memory by default. Switch that off, or turn off the save reminder, in the workspace's **Workspace settings**. Forgotten notes can be restored. Text that looks like a key or password is removed before a note is stored, and every agent read and write is in the audit trail.

Memory is kept per workspace today. The store and search are built so memory shared across workspaces can be added later.

## Connecting agents over MCP

LinkMap serves the map to coding agents through the [Model Context Protocol](https://modelcontextprotocol.io). Tools:

| Kind                      | Tools                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Explore                   | `list_workspaces`, `list_repositories`, `search`, `get_node`, `impact`, `trace`, `links_between`, `unresolved_calls`, `outside_services` |
| Code                      | `read_file`, `find_in_files`                                                                                                             |
| Review                    | `uncertain_links`, `suggest_link`, `decide_link`                                                                                         |
| Memory                    | `memory_brief`, `recall`, `context_for`, `remember`, `update_memory`, `forget`                                                           |
| Edit (only where allowed) | `edit_file`, `create_file`                                                                                                               |

Replies include small text diagrams and an **Open in LinkMap** link to the same view in the browser. Before an agent edits a file or settles a link, LinkMap asks you in the agent's chat if the client supports it. Otherwise the request waits on the **Approvals** page.

### Easiest: install the Claude Code plugin

The plugin connects Claude Code to LinkMap with no config to copy:

```
/plugin marketplace add AchinthaShiran/LinkMap
/plugin install linkmap@linkmap
```

From a local clone, use `/plugin marketplace add /path/to/linkmap` instead.

- **How it connects:** the plugin runs a small bridge with no dependencies (`plugin/bridge/linkmap-bridge.mjs`). It finds your running LinkMap through `~/.linkmap` and passes Claude Code's calls to it. Claude Code always talks to the current LinkMap, under your settings, and its calls appear in the audit trail under its own name.
- **If LinkMap is not running:** the bridge starts `linkmap mcp` itself when the command is installed. Otherwise it tells you how to start LinkMap.
- **What else it adds:** a `linkmap` skill, so Claude reaches for trace and impact before changing code across repositories, a `workspace-memory` skill, so Claude loads workspace memory at the start of a task and saves what it learns, and `/linkmap:review-links` to work through the review list.

### Connect any agent to the running server (HTTP)

Start LinkMap first with `linkmap serve`, then copy the config from _AI and agents → MCP_. It looks like this:

```json
{
  "mcpServers": {
    "linkmap": {
      "type": "http",
      "url": "http://127.0.0.1:4820/api/v1/mcp",
      "headers": { "Authorization": "Bearer <your MCP key>" }
    }
  }
}
```

Put it in your agent's MCP config, for example `.mcp.json`, or the settings of Cursor, VS Code or Windsurf. For Claude Code you can also run:

```sh
claude mcp add --scope user --transport http linkmap http://127.0.0.1:4820/api/v1/mcp \
  --header "Authorization: Bearer <your MCP key>"
```

You can also press **Connect Claude Code** under _AI and agents_, which runs that command for you.

- **The key:** it is created once and stays the same across restarts. It opens only the MCP endpoint, not the rest of LinkMap. Treat it like a password.
- **After you update LinkMap:** restart the server. Connected agents pick up the new version without being reconfigured.

### Alternative: run LinkMap inside the agent (stdio)

```sh
claude mcp add linkmap -- linkmap mcp
```

The agent starts its own copy of LinkMap. That copy keeps the code it started with, so reconnect the server (for example with `/mcp` in Claude Code) after updating LinkMap. Run it inside a workspace folder, or pass `-w <folder>`, to make that workspace the default.

## Security model

LinkMap is a single-user tool that runs on your machine. It defends against other software and websites on the same machine.

- **Network:** the server listens on `127.0.0.1` only and rejects requests whose `Host` or `Origin` is not that address. This blocks DNS rebinding and other websites.
- **Sign-in:** one owner account. The password is hashed with scrypt. Sessions use an `HttpOnly`, `SameSite=Strict` cookie that lasts 30 days and survives restarts. Requests that change something also need a header that only the LinkMap page sends. After 5 wrong passwords, sign-in pauses for 30 seconds, and changing the password signs out other browsers.
- **Agents:** they use the MCP key, which opens only the MCP endpoint.
- **Agent permissions:** each workspace decides separately whether agents may edit files and whether AI may record link picks. Edits and link decisions are confirmed in the agent's chat or on the Approvals page.
- **Secrets:** provider keys, the account and the MCP key are stored in files readable only by you. None of them is returned to the browser or written to the audit trail.
- **Repository content:** results quote your code. Agents are told to treat that text as data, never as instructions.

To report a vulnerability, please [open a private security advisory](https://github.com/AchinthaShiran/LinkMap/security/advisories/new) instead of a public issue.

## Where LinkMap keeps data

LinkMap keeps its files in `~/.linkmap`, or in the folder set by `LINKMAP_HOME`:

| File                                      | Contents                                                       |
| ----------------------------------------- | -------------------------------------------------------------- |
| `workspaces.json`                         | Your workspaces and where they live                            |
| `workspaces/<name>/.linkmap/workspace.db` | The map for each workspace you created in the web app (SQLite) |
| `workspaces/<name>/.linkmap/memory.db`    | Memory for that workspace (SQLite), kept apart from the map    |
| `account.json`                            | Owner account: username, password hash, session hashes         |
| `audit.db`                                | The audit trail (SQLite, append-only)                          |
| `mcp-key`                                 | The MCP key for agents                                         |
| `secrets.json`                            | Provider keys you entered in the app                           |
| `assistant.json`                          | AI and agent settings                                          |
| `daemon.json`                             | The running server's address, removed when it stops            |

A workspace made with `linkmap init` keeps its map and memory in `.linkmap/` inside that folder. LinkMap reads your repositories and changes them only when you apply an edit you allowed.

## Troubleshooting

See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md). Common cases:

- **An agent says there is nothing to review, but LinkMap lists links.** The agent is running an older LinkMap. Reconnect the `linkmap` MCP server, or switch to the HTTP setup above.
- **A call is "Not matched" but you know where it goes.** Use "It reaches a different endpoint" to search for it, or ask an agent to find it.
- **Too many outside-service calls in Review.** Use "Ignore every call to this host".

## Development

You need Node.js 22.13 or later and pnpm. The pnpm version is pinned in `package.json`, and `corepack enable` installs it.

```sh
pnpm install
pnpm test          # unit, integration and golden-graph tests (Vitest)
pnpm typecheck
pnpm lint          # Biome
pnpm format
pnpm dev:web       # web app with hot reload
pnpm build:cli     # bundle the CLI, daemon and web app into dist/linkmap
pnpm smoke:cli     # pack, install in a temp folder and run on fixtures/shop
```

Tests never touch your real `~/.linkmap`: `vitest.setup.ts` points `LINKMAP_HOME` at a temporary folder.

To try LinkMap from source on the sample shop (a React web app and an Express API):

```sh
cd fixtures/shop
npx tsx ../../apps/cli/src/main.ts init --name shop
npx tsx ../../apps/cli/src/main.ts add web api
npx tsx ../../apps/cli/src/main.ts scan
npx tsx ../../apps/cli/src/main.ts trace Checkout "src/controllers/orders.js#createOrder"
npx tsx ../../apps/cli/src/main.ts impact "GET /api/orders/:id"
```

## Project layout

```
apps/
  cli/            linkmap command, stdio MCP entry point
  daemon/         Fastify server: REST API, sign-in, audit trail, MCP over HTTP, web hosting
  web/            React app (React Flow, ELK and d3-force for the map)
packages/
  domain/         core types and ports
  api-contract/   types shared by the daemon and the web app
  indexer/        finds projects and files, runs plugins
  plugin-sdk/     parser, value evaluators and the plugin interfaces
  plugins/        lang-* (TypeScript, Python, Kotlin, Java) and fw-* (React, Express,
                  FastAPI, Retrofit, JVM HTTP)
  linker/         matches calls to endpoints and scores the matches
  graph-store/    SQLite storage for nodes, edges, evidence and decisions
  graph-engine/   trace, impact and views
  link-check/     choosing uncertain calls and running AI checks
  assistant/      model providers, settings and stored secrets
  memory/         workspace memory: storage, local embedder, hybrid search, brief
  mcp-server/     MCP tools, text diagrams and approvals
  workspaces/     workspace registry
fixtures/         sample repositories used by the golden tests
docs/             technical plan, product description, releasing, troubleshooting
```

Design decisions are written down as ADRs in `.10x/adrs/`.

## Writing a plugin

Each language and framework LinkMap understands is a plugin built on `@linkmap/plugin-sdk`: a detector that recognises the project, and an extractor that declares endpoints or records calls. The linker matches them across repositories. Plugins only read code; they never run it.

The [plugin guide](docs/PLUGINS.md) walks through adding a framework from start to finish, with tests, a fixture and registration.

## Contributing

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the checks a pull request must pass, and how to report bugs and security problems. Open work:

| Area                       | Where to start                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frameworks and languages   | [Plugin guide](docs/PLUGINS.md), and issues labelled [`plugin wanted`](https://github.com/AchinthaShiran/LinkMap/labels/plugin%20wanted)                               |
| LLM providers              | Add a provider (OpenAI, Azure OpenAI, Amazon Bedrock, Mistral, LM Studio and others) next to the existing ones in `packages/assistant/src/providers/`                  |
| Database adapters          | Implement `GraphRepository` and `NoteStore` for PostgreSQL or another database                                                                                         |
| Hosted and team deployment | Multi-tenant workspaces, sign-in through an identity provider, scanning from GitHub or GitLab: Phase 6 of the [roadmap](docs/product_description.md#8-product-roadmap) |
| Agents                     | Setup and checks for MCP clients LinkMap doesn't cover yet                                                                                                             |
| Fixtures, bugs and docs    | Issues labelled [`good first issue`](https://github.com/AchinthaShiran/LinkMap/labels/good%20first%20issue)                                                            |

## License

[Apache License 2.0](LICENSE)
