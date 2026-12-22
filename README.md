# LinkMap

LinkMap is a local-first tool that maps how your repositories connect: frontend components to API calls, API calls to backend handlers, and on through services, databases and events.

Status: early development (Phase 1). See [docs/TECHNICAL_PLAN.md](docs/TECHNICAL_PLAN.md) for the design and [docs/product_description.md](docs/product_description.md) for the product scope.

## Install

Requires Node.js 22.13 or later. LinkMap uses Node's built-in SQLite and a WebAssembly parser, so nothing is compiled during install.

Until it is on npm, install the tarball from a [GitHub release](../../releases):

```sh
npm install -g ./linkmap-0.1.0.tgz
```

## Use

Run these in a folder that will hold the workspace (often the parent of your repositories):

```sh
linkmap init                      # creates .linkmap/ here
linkmap add ./web ./api           # add one or more repositories
linkmap scan                      # index and link them
linkmap search order              # find components, functions, endpoints
linkmap show "POST /api/orders"   # what it calls, who calls it, and why
linkmap trace Checkout createOrder
linkmap review                    # links LinkMap was unsure about
linkmap serve                     # open the map in your browser
```

Each workspace is a separate system: links never cross between workspaces. `linkmap serve` serves all of them; switch between them in the browser, or create one and add repositories there with a folder picker. `linkmap workspaces` lists them.

Supported: React (fetch, axios and your own wrapper functions), Android and other JVM apps in Kotlin or Java (Retrofit, HttpURLConnection, OkHttp, Ktor), Express and FastAPI. On the overview, select the line between two repositories to list every call behind it.

When the HTTP method is passed into a helper, such as `request('POST', '/api/orders')` or a Kotlin `send(method = "DELETE", ...)`, LinkMap reads it at each call site.

## Ask, and connect your agents

In the browser, **Ask** answers questions about a workspace from its map and code, and names the file behind each answer. Choose the model under **Assistant**: Claude API, Claude on Vertex AI, Gemini on Vertex AI, or a local Ollama model. Enter keys and project details there, or set them as environment variables (`ANTHROPIC_API_KEY`; `ANTHROPIC_VERTEX_PROJECT_ID` and `CLOUD_ML_REGION`; `GOOGLE_CLOUD_PROJECT` and `GOOGLE_CLOUD_LOCATION`; `OLLAMA_HOST`). Values you enter are kept in `~/.linkmap/secrets.json`, readable only by you, and an environment variable always takes precedence.

The assistant can propose file changes in workspaces where you allow it; each one is shown as a diff and written only when you apply it.

Other agents get the same tools over MCP:

```sh
claude mcp add linkmap -- linkmap mcp
```

Run it inside a workspace folder, or pass `-w <folder>`, to make that workspace the default. Agents connected this way write changes directly, so the same per-workspace setting applies.

`linkmap --help` lists every command. If something looks wrong, see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Check uncertain links with AI

Some calls match no endpoint, or match two almost equally well. In Assistant settings, under AI link checks, allow a workspace, pick a provider and model, and set the limits (calls per check, tokens per check, tokens per month). The review list then has a "Check with AI" button. Only those uncertain calls are sent, and the model may only choose among the candidate endpoints LinkMap already found. Its pick shows as an inferred link marked AI; your own confirm or reject always wins.

The Claude API provider also works without a key: press "Sign in with Claude Console" on its card in Assistant settings (it runs `ant auth login`, which needs the Anthropic CLI). Usage is billed as API usage. To use a Claude subscription instead, connect Claude Code (`claude mcp add linkmap -- node <path>/linkmap.mjs mcp`) and ask it to review uncertain links; it uses the `uncertain_links` and `suggest_link` tools in the workspaces you allowed. In Claude Code, `/mcp__linkmap__review_links` hands it the pending links and the steps to settle them. Whatever it records shows in the open LinkMap page within a second, without a reload.

## Requirements for development

- Node.js 22.13 or later
- pnpm (the version is pinned in `package.json`; `corepack enable` picks it up)

## Development

```sh
pnpm install
pnpm test        # unit and golden-graph tests
pnpm typecheck
pnpm lint
pnpm build:cli   # bundle into dist/linkmap (see .10x/adrs/0005)
pnpm smoke:cli   # pack, install in a temp folder and run on fixtures/shop
```

## License

Apache-2.0

## Try it

```sh
pnpm install
cd fixtures/shop
npx tsx ../../apps/cli/src/main.ts init --name shop
npx tsx ../../apps/cli/src/main.ts add web api
npx tsx ../../apps/cli/src/main.ts scan
npx tsx ../../apps/cli/src/main.ts trace Checkout "src/controllers/orders.js#createOrder"
npx tsx ../../apps/cli/src/main.ts impact "GET /api/orders/:id"
```
