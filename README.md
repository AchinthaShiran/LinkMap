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

`linkmap --help` lists every command. If something looks wrong, see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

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
