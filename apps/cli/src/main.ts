import './silence-warnings.js';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Print } from './commands.js';

const HELP = `linkmap — see how your repositories connect

Usage:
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
  linkmap serve [--port <n>]          Open the web UI for all workspaces
  linkmap mcp                         Serve the map to AI agents over MCP (stdio)

<node> is a name (OrderList), a qualified name (src/api/orders.js#listOrders),
an endpoint ("GET /api/orders/:id") or an id.

Options:
  -w, --workspace <dir>   Folder that contains .linkmap (default: search upward)
  -v, --version
  -h, --help`;

/** package.json beside the bundle (ADR-0005), else the workspace root in development. */
function version(): string {
  for (const rel of ['./package.json', '../../../package.json']) {
    try {
      return (
        JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as { version: string }
      ).version;
    } catch {}
  }
  return 'unknown';
}

export async function run(argv: string[], cwd: string, print: Print): Promise<number> {
  // Loaded lazily so the warning filter is installed before node:sqlite is imported.
  const commands = await import('./commands.js');
  const { CliError, openWorkspace } = await import('./workspace.js');
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      workspace: { type: 'string', short: 'w' },
      name: { type: 'string' },
      port: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    print(version());
    return 0;
  }
  const [command, ...args] = positionals;
  if (!command || values.help) {
    print(HELP);
    return 0;
  }

  try {
    if (command === 'init') {
      commands.init(values.workspace ?? cwd, values.name, print);
      return 0;
    }
    if (command === 'workspaces') {
      commands.workspaces(print);
      return 0;
    }
    if (command === 'serve') {
      // The daemon runs until the process exits.
      await commands.serve(cwd, values.workspace, values.port ? Number(values.port) : 4820, print);
      return await new Promise<number>(() => {});
    }
    if (command === 'mcp') {
      const { serveMcp } = await import('./mcp.js');
      await serveMcp(cwd, values.workspace, version());
      return await new Promise<number>(() => {});
    }
    const repo = openWorkspace(cwd, values.workspace);
    try {
      const need = (n: number, usage: string) => {
        if (args.length < n) throw new CliError(`Usage: linkmap ${usage}`);
      };
      switch (command) {
        case 'add':
          await commands.add(repo, cwd, args, print);
          break;
        case 'scan':
          await commands.scan(repo, print);
          break;
        case 'projects':
          commands.projects(repo, print);
          break;
        case 'search':
          need(1, 'search <text>');
          commands.search(repo, args.join(' '), print);
          break;
        case 'show':
          need(1, 'show <node>');
          commands.show(repo, args.join(' '), print);
          break;
        case 'trace':
          need(2, 'trace <from> <to>');
          commands.trace(repo, args[0] as string, args[1] as string, print);
          break;
        case 'impact':
          need(1, 'impact <node>');
          commands.impact(repo, args.join(' '), print);
          break;
        case 'review':
          commands.review(repo, print);
          break;
        case 'link':
          need(2, 'link <reference-id> <node>');
          commands.decide(repo, args[0] as string, args.slice(1).join(' '), print);
          break;
        case 'reject':
          need(1, 'reject <reference-id>');
          commands.decide(repo, args[0] as string, null, print);
          break;
        default:
          throw new CliError(`Unknown command "${command}". Run linkmap --help.`);
      }
    } finally {
      repo.close();
    }
    return 0;
  } catch (error) {
    if (error instanceof CliError) {
      print(error.message);
      return 1;
    }
    throw error;
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll('\\', '/').replace(/^\//, '')}`) {
  process.exitCode = await run(process.argv.slice(2), process.cwd(), (line = '') =>
    console.log(line),
  );
}
