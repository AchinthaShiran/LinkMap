# Troubleshooting

LinkMap runs only on your machine. Everything it knows is in the `.linkmap/` folder of your workspace.

## A link is missing or wrong
1. `linkmap review` lists calls LinkMap could not match, or matched with low confidence. Confirm with `linkmap link <reference-id> <endpoint>` or reject with `linkmap reject <reference-id>`. Your decisions survive rescans.
2. `linkmap show <node>` prints the evidence for each link: file, line and the reason it matched.
3. If the scan printed `syntax errors in <file>`, links from that file may be incomplete. Fix the file and scan again.
4. Calls whose URL is built at runtime (from a config object, a function result) cannot be read statically and appear as unresolved. This is expected.

## The scan prints `error <file>: ...`
That file was skipped; the rest of the scan finished. Please [open an issue](https://github.com/AchinthaShiran/LinkMap/issues) with the message and, if you can, a minimal file that reproduces it.

## `linkmap serve` problems
- **Sent back to the sign-in page:** your sign-in ended. It lasts 30 days, and ends earlier if you sign out or someone changes the password. Sign in again.
- **421 or 403:** the page was opened through a different host name (e.g. a proxy or a custom hosts entry). Use the exact `127.0.0.1` link.
- **Port in use:** `linkmap serve --port 0` picks a free port.

## Forgot your password
LinkMap has a single account and stores only a hash of its password, so the password cannot be recovered or shown. Remove the account and create a new one:

1. Stop LinkMap (Ctrl+C in the terminal running `linkmap serve`).
2. Delete `account.json` from the LinkMap folder: `~/.linkmap` (on Windows `%USERPROFILE%\.linkmap`), or the folder `LINKMAP_HOME` points to.
3. Start LinkMap again and open it. You will see **Create your account**.

Your workspaces, maps, review decisions, settings and the audit trail stay as they were. Every browser that was signed in is signed out. Agents connected with the MCP key keep working, because the key is stored separately in `mcp-key`.

Only someone who can already edit files in your user profile can do this, which is also what it takes to read your repositories directly.

## Start over
Delete the `.linkmap/` folder and run `init`, `add` and `scan` again. You lose only your confirm/reject decisions.

## Reporting a bug
Include `linkmap --version` (or the release tag), your Node version (`node -v`), your OS, and the command output. Do not attach `.linkmap/`: it contains excerpts of your code.
