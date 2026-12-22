# Contributing to LinkMap

Thanks for helping. LinkMap maps how repositories connect, and most of its reach comes from plugins: each language and framework it understands is a small package. Adding one is the most useful contribution you can make, and you don't need to know the rest of the codebase to do it.

## Ways to contribute

- **Support a framework or language.** Vue, Angular, Next.js, NestJS, Django, Flask, Spring Boot, ASP.NET Core, Go, Swift, Flutter, GraphQL, gRPC and message queues are all open. Start with the [plugin guide](docs/PLUGINS.md). Issues labelled `plugin wanted` list the ones people have asked for.
- **Improve matching.** A call LinkMap can't resolve, or links to the wrong endpoint, makes a good issue. A failing fixture that shows it makes a better one.
- **Add a fixture.** A small sample project in `fixtures/` with the links it should produce. These catch regressions and are a good first pull request.
- **Add an LLM provider.** Ask and the AI link checks run through providers in `packages/assistant/src/providers/` (Claude API, Vertex AI, Gemini, Ollama today). OpenAI, Azure OpenAI, Amazon Bedrock, Mistral and local servers such as LM Studio are all open. Follow an existing provider such as `ollama.ts`, register it in `packages/assistant/src/provider.ts`, and keep its keys in `~/.linkmap/secrets.json` like the others.
- **Add a database adapter.** Maps and memory are stored through two interfaces, `GraphRepository` (`packages/domain/src/ports.ts`) and `NoteStore` (`packages/memory/src/types.ts`). SQLite is the only implementation today; a PostgreSQL adapter is the first one wanted, and it must pass the same tests the SQLite one does.
- **Help build the hosted version.** Running LinkMap as a shared web service for a team is on the roadmap (Phase 6 in `docs/product_description.md`): multi-tenant workspaces, sign-in through an identity provider, scanning repositories straight from GitHub or GitLab, and remote MCP access. These are large pieces of work, so open an issue to agree on the design before writing code.
- **Connect more agents.** Setup instructions and checks for MCP clients LinkMap doesn't cover yet.
- **Fix bugs and improve docs.** Issues labelled `good first issue` are a place to start.

For anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it.

## Set up a development checkout

You need Node.js 22.13 or later and pnpm. The pnpm version is pinned in `package.json`; `corepack enable` installs it.

```sh
git clone https://github.com/AchinthaShiran/LinkMap.git
cd LinkMap
corepack enable
pnpm install
pnpm test
```

Useful commands:

| Command                  | What it does                                                   |
| ------------------------ | -------------------------------------------------------------- |
| `pnpm test`              | Unit, integration and golden-graph tests (Vitest)              |
| `pnpm test:watch`        | The same, rerunning on change                                  |
| `pnpm typecheck`         | TypeScript, including the web app                              |
| `pnpm lint`              | Biome lint and format check                                    |
| `pnpm format`            | Fix formatting                                                 |
| `pnpm dev:web`           | Web app with hot reload                                        |
| `pnpm linkmap <command>` | Run the CLI from source, e.g. `pnpm linkmap scan`              |
| `pnpm build:cli`         | Bundle the CLI, server and web app into `dist/linkmap`         |
| `pnpm smoke:cli`         | Pack, install in a temporary folder and run on `fixtures/shop` |

Tests never touch your real `~/.linkmap`: `vitest.setup.ts` points `LINKMAP_HOME` at a temporary folder. Keep it that way in new tests.

To try your change on a real project, run `pnpm build:cli`, then `node dist/linkmap/linkmap.mjs serve` and add your repositories in the browser.

## Where things live

| Folder                               | Contents                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `packages/plugins/`                  | Language (`lang-*`) and framework (`fw-*`) plugins                           |
| `packages/plugin-sdk/`               | The plugin interfaces, parser, and helpers that evaluate strings and imports |
| `packages/workspaces/src/plugins.ts` | The list of plugins LinkMap runs                                             |
| `packages/linker/`                   | Matches calls to endpoints across repositories and scores the matches        |
| `packages/mcp-server/`               | The tools agents call                                                        |
| `apps/daemon/`                       | The local server: REST API, sign-in, MCP over HTTP                           |
| `apps/web/`                          | The web app                                                                  |
| `fixtures/`                          | Sample repositories for the golden tests                                     |
| `.10x/adrs/`                         | Architecture decisions and the reasons behind them                           |

The README has the [full layout](README.md#project-layout).

## Making a change

1. Create a branch from `main`.
2. Make the change with tests. A bug fix comes with a test that failed before it.
3. Run `pnpm test`, `pnpm typecheck` and `pnpm lint`. All three must pass; CI runs the same.
4. If you changed how LinkMap is structured (a new package, a change to data flow, the graph schema or the MCP tools), add an ADR in `.10x/adrs/` saying what you decided and what you considered instead.
5. Open a pull request that says what changed and why, and how you tested it. Link the issue it closes.

### Commits

Keep each commit to one change, with a message that says what changed in the imperative ("Add Fastify route plugin"), and why in the body when it isn't obvious. Prefer a few clear commits to one large one.

### Code style

- Biome formats and lints; run `pnpm format` before committing.
- TypeScript is strict. Avoid `any`; if you need it, leave a comment saying why.
- Write comments for why, not what.
- User-facing text (web app, CLI output, MCP tool descriptions) is plain and specific: say what something does, in sentence case, without marketing words.

## Rules that keep LinkMap safe

LinkMap reads people's code and runs on their machine. These rules aren't negotiable:

- **Plugins only read code; they never run it.** No `require`, `import()`, `eval` or child processes on user files. Parse with tree-sitter.
- **Secrets stay out of the map.** Don't store connection strings, keys or passwords in node props. `redactSecrets` in the plugin SDK removes common ones from snippets and URLs; use it for anything you copy from source.
- **Tests don't write to `~/.linkmap`** or anywhere outside temporary folders.
- **Nothing leaves the machine** unless the user turned on an AI feature and picked a cloud model.

## Reporting bugs

Open an issue with your OS, Node.js version, LinkMap version (`linkmap --version`) and the steps to reproduce. If a link is wrong, a minimal snippet of the calling code and the endpoint is the most useful thing you can include.

Do not attach the contents of `.linkmap/`, `~/.linkmap/` or your repositories: they can contain your code and keys.

To report a security problem, [open a private security advisory](https://github.com/AchinthaShiran/LinkMap/security/advisories/new) instead of a public issue.

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
