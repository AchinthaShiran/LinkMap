# Writing a LinkMap plugin

This guide adds support for a new framework, step by step. The example is a Fastify plugin: it teaches LinkMap that `fastify.get('/orders/:id', handler)` declares an endpoint, so calls from a frontend can link to it. The same steps work for any server framework, and the [client section](#client-side-plugins-calls) covers frameworks that make calls instead.

Read [CONTRIBUTING.md](../CONTRIBUTING.md) first for setup and the rules every plugin follows. The most important one: **plugins only read code, they never run it.**

## How LinkMap reads code

1. A **detector** looks at each repository's manifest and gives it types, such as `express-service` or `react-app`.
2. The indexer parses each source file with [tree-sitter](https://tree-sitter.github.io/) and runs the **extractor plugins** whose `appliesTo` accepts the repository's types. Extractors run in two phases:
   - `declare`: what the file defines (functions, components, classes, endpoints);
   - `reference`: what it calls (HTTP requests, functions in other files).

   Declarations come first so a call can be attributed to the function or endpoint it sits inside.
3. The **linker** matches every HTTP call to the endpoint that serves it, across repositories, and scores how sure it is.

A framework plugin usually only does step 2 for one framework. Language plugins (`lang-typescript`, `lang-python`, and so on) already declare the functions and classes in each file; yours adds what's specific to the framework.

## What a plugin is

Two small objects from `@linkmap/plugin-sdk` (see `packages/plugin-sdk/src/plugin.ts`):

```ts
interface ProjectDetector {
  readonly name: string;
  /** Returns the types this repository has, e.g. ['fastify-service'], or []. */
  detect(rootPath: string, packageJson: PackageJson | undefined): string[];
}

interface ExtractorPlugin {
  readonly name: string;      // "fw-fastify"
  readonly version: string;   // bump when the output changes, so files are read again
  readonly phase: 'declare' | 'reference';
  readonly languages: readonly SourceLanguage[];
  appliesTo(project: ProjectInfo): boolean;
  extract(ctx: ExtractionContext): void;
}
```

In `extract`, `ctx.file` has the parsed file (`tree`, `content`, `path`, `project`) and `ctx.facts` records what you find:

| Method | Use it for |
| --- | --- |
| `facts.declare({ kind, name, qualifiedName, syntax, props })` | A node this file defines, such as an endpoint. Returns its id. Calls inside `syntax` are attributed to it. |
| `facts.httpCall(syntax, producer, { method, url, baseHint, via })` | An HTTP request the code makes. |
| `facts.symbolRef(syntax, producer, { kind: 'calls', name, importedFrom, fromNodeId })` | A call to a named function, such as a route's handler. |
| `facts.setNodeProps(id, props)` / `facts.setFileProps(props)` | Extra data the linker needs, such as router prefixes. |

`producer` is a short tag such as `'fw-fastify@1'`; it keeps reference ids stable.

The SDK also has helpers that evaluate code without running it:

- `collectConstants(root)` and `evaluateString(node, constants)` turn `` `${BASE}/orders` `` or `API + '/orders'` into a string when the parts are constants (JavaScript and TypeScript; `py-eval`, `kt-eval` and `jvm-eval` do the same for Python, Kotlin and Java).
- `collectImports(root)` maps local names to the module they came from.
- `isTestPath(path)` tells you to skip test files, whose throwaway routes aren't part of the system.

## Step 1: find the closest plugin and copy it

| Your framework | Start from |
| --- | --- |
| A JavaScript or TypeScript server | `packages/plugins/fw-express` |
| A Python server | `packages/plugins/fw-fastapi` |
| A JavaScript HTTP client | `packages/plugins/fw-react` |
| A Kotlin or Java client | `packages/plugins/fw-retrofit`, `packages/plugins/fw-jvm-http` |

```sh
cp -r packages/plugins/fw-express packages/plugins/fw-fastify
rm -rf packages/plugins/fw-fastify/node_modules
```

Rename the package in `packages/plugins/fw-fastify/package.json` to `@linkmap/plugin-fw-fastify`, then run `pnpm install`.

## Step 2: detect the project

```ts
import { hasDependency, type ProjectDetector } from '@linkmap/plugin-sdk';

export const fastifyDetector: ProjectDetector = {
  name: 'fastify',
  detect: (_root, pkg) => (hasDependency(pkg, 'fastify') ? ['fastify-service'] : []),
};
```

For languages without a `package.json`, read the manifest yourself from `rootPath` (`requirements.txt`, `pyproject.toml`, `build.gradle`, `pom.xml`, `go.mod`). `fw-fastapi` and `fw-retrofit` show how.

## Step 3: declare the endpoints

Find route calls in the syntax tree and declare an endpoint for each. Explore the tree first: the [tree-sitter playground](https://tree-sitter.github.io/tree-sitter/7-playground.html) shows the node types for any snippet, or print `ctx.file.tree.rootNode.toString()` in a test.

```ts
import {
  collectConstants,
  collectImports,
  type ExtractorPlugin,
  evaluateString,
  isTestPath,
} from '@linkmap/plugin-sdk';

const PRODUCER = 'fw-fastify@1';
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'all']);

export const fastifyPlugin: ExtractorPlugin = {
  name: 'fw-fastify',
  version: '1',
  phase: 'declare',
  languages: ['typescript', 'tsx', 'javascript'],
  appliesTo: (project) => project.types.includes('fastify-service'),
  extract(ctx) {
    if (isTestPath(ctx.file.path)) return;
    const root = ctx.file.tree.rootNode;
    const constants = collectConstants(root);
    const imports = collectImports(root);

    for (const call of root.descendantsOfType('call_expression')) {
      // fastify.get('/orders/:id', handler)
      const callee = call.childForFieldName('function');
      if (callee?.type !== 'member_expression') continue;
      const method = callee.childForFieldName('property')?.text;
      const args = call.childForFieldName('arguments')?.namedChildren ?? [];
      if (!method || !METHODS.has(method) || !args[0]) continue;

      const path = evaluateString(args[0], constants)?.value;
      if (!path?.startsWith('/')) continue;

      const httpMethod = method === 'all' ? '*' : method.toUpperCase();
      const endpointId = ctx.facts.declare({
        kind: 'endpoint',
        name: `${httpMethod} ${path}`,
        qualifiedName: `${callee.text}(${path})`,
        syntax: call,
        props: { method: httpMethod, localPath: path, framework: 'fastify' },
      });

      // A named handler links the endpoint to the function that serves it.
      const handler = args.at(-1);
      if (handler?.type === 'identifier') {
        const importedFrom = imports.get(handler.text);
        ctx.facts.symbolRef(handler, PRODUCER, {
          kind: 'calls',
          name: handler.text,
          fromNodeId: endpointId,
          ...(importedFrom ? { importedFrom } : {}),
        });
      }
    }
  },
};
```

What the linker needs from an endpoint:

- `kind: 'endpoint'`;
- `props.method`: the HTTP method in capitals, or `'*'` for any;
- `props.localPath`: the path as written. Parameters written as `:id`, `{id}` or `[id]` are understood. For another syntax, such as Flask's `<int:id>`, either convert it to `{id}` in the plugin or teach `isParam` in `packages/linker/src/paths.ts` about it.

Calls inside an inline handler (`fastify.post('/', async (req) => createOrder(req.body))`) are attributed to the endpoint automatically, because the handler sits inside the `syntax` you declared.

### When routes get a prefix somewhere else

Express mounts routers with `app.use('/api', router)`, and Fastify registers them with `fastify.register(routes, { prefix: '/api' })`. The prefix and the route are often in different files, so the plugin can't see the full path. Record the mounts with `setFileProps`, and add a small function in `packages/linker/src/` that composes the full paths, as `express-routes.ts` and `fastapi-routes.ts` do. Then wire it into `linker.ts` next to `composeExpressPaths`.

Leave this out of your first version if you like: endpoints without a prefix link already, and prefixes can come in a second pull request.

## Step 4: test it

Plugin tests run your extractor on a snippet with `extractSource`. Run the language plugin with it, as the indexer does:

```ts
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';
import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { fastifyPlugin } from '../src/index.js';

const run = (source: string) =>
  extractSource({
    source,
    path: 'src/routes.js',
    types: ['fastify-service'],
    plugins: [typescriptPlugin, fastifyPlugin],
  });

describe('fw-fastify', () => {
  it('declares endpoints and links named handlers', async () => {
    const facts = await run(`
      import { getOrder } from './orders.js';
      fastify.get('/orders/:id', getOrder);
      fastify.post('/orders', async (req) => createOrder(req.body));`);

    expect(facts.nodes.filter((n) => n.kind === 'endpoint').map((n) => n.name)).toEqual([
      'GET /orders/:id',
      'POST /orders',
    ]);
    const handler = facts.references.find((r) => r.type === 'symbol' && r.name === 'getOrder');
    expect(handler?.importedFrom).toBe('./orders.js');
  });

  it('skips test files', async () => {
    const facts = await extractSource({
      source: `fastify.get('/x', h);`,
      path: 'test/app.test.js',
      types: ['fastify-service'],
      plugins: [typescriptPlugin, fastifyPlugin],
    });
    expect(facts.nodes.some((n) => n.kind === 'endpoint')).toBe(false);
  });
});
```

Cover the forms people actually write: string paths, template strings with constants, named and inline handlers, and anything the framework's documentation shows on its first page. Add a test for each bug you fix.

## Step 5: add a fixture and a golden test

A fixture is a small, realistic pair of repositories under `fixtures/`, such as a React app that calls your Fastify API, plus an `expected-links.json` listing the endpoints and the links that should come out:

```json
{
  "endpoints": ["GET /api/orders/:id", "POST /api/orders"],
  "http": [{ "from": "web:src/api/orders.js#getOrder", "to": "api:GET /api/orders/:id" }],
  "unresolved": []
}
```

Copy one of the golden tests in `packages/linker/test/` (`golden-chat.test.ts` is the shortest) and point it at your fixture with your detector and plugin. The golden test indexes both repositories, runs the linker and checks the result against the JSON. It proves the plugin works end to end, not only on snippets.

Keep fixtures small and made up. Don't copy code from projects you don't own.

## Step 6: register the plugin

Add it to `packages/workspaces/src/plugins.ts`:

```ts
import { fastifyDetector, fastifyPlugin } from '@linkmap/plugin-fw-fastify';

export const PLUGINS = [
  // ...
  expressPlugin,
  fastifyPlugin,
  // ...
];
export const DETECTORS = [reactDetector, expressDetector, fastifyDetector, fastapiDetector, androidDetector];
```

and add `"@linkmap/plugin-fw-fastify": "workspace:*"` to `packages/workspaces/package.json`. The CLI, the server and the MCP server all build their indexer from this list.

Then try it on a real project:

```sh
pnpm install
pnpm build:cli
node dist/linkmap/linkmap.mjs serve
```

## Step 7: open the pull request

- `pnpm test`, `pnpm typecheck` and `pnpm lint` pass.
- Add the framework to the support table in the README, under "What it supports".
- In the description, list what the plugin understands and what it doesn't yet (for example "route prefixes from `register` are not composed yet").

## Client-side plugins: calls

A plugin for an HTTP client (Vue with axios, Angular `HttpClient`, Swift `URLSession`, Dart `http`) runs in the `reference` phase and records calls instead of endpoints:

```ts
ctx.facts.httpCall(call, 'fw-myclient@1', {
  method: 'GET',                   // leave out when it can't be known
  url: '/api/orders/{}',           // the evaluated URL; write {} for parts you can't know
  baseHint: 'API_BASE',            // the base URL's name, when the URL is relative to one
});
```

The linker matches the method and path against every endpoint in the workspace. A call to a full URL on another host becomes an outside service. Projects often wrap requests in their own function (`api.get(path)`). `fw-react` shows how to find those wrappers and record a call at each place they're used, with the URL from that call's argument.

## Adding a language

A new language needs a tree-sitter grammar and a language plugin before any framework plugin can run on it:

1. Add the grammar's `.wasm` file to `GRAMMAR_FILES` in `packages/plugin-sdk/src/parser.ts` (`tree-sitter-wasms` ships many), and the file extensions to `languageFor` in `run.ts`.
2. Add the language to `SourceLanguage` in `plugin.ts`.
3. Copy the build step that bundles grammars in `scripts/build-cli.mjs`, so the `.wasm` ships with the CLI.
4. Write a `lang-*` plugin that declares the functions, classes and methods in each file and records the calls between them. `lang-python` is the smallest to copy.
5. If the language builds URLs from constants, add an evaluator like `py-eval.ts`.

This is a bigger change, so open an issue first and we'll plan it together.

## Getting help

Open a draft pull request early, or an issue tagged `plugin wanted` describing the framework, with a few snippets of the code it should understand. Questions about the syntax tree are welcome.
