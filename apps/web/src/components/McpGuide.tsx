/** Explains LinkMap's MCP server: what it is, what agents can do with it, and how to check it. */

const GROUPS: { title: string; when: string; tools: [string, string][] }[] = [
  {
    title: 'Read the map',
    when: 'Always available',
    tools: [
      ['list_workspaces, list_repositories', 'Which workspaces and repositories LinkMap knows'],
      ['search, get_node', 'Find a component, function or endpoint and its details'],
      ['impact, trace', 'What depends on something, and the route a call takes'],
      ['links_between, unresolved_calls', 'How two repositories connect, and calls with no match'],
      ['outside_services', 'Databases, services and APIs the code reaches outside the workspace'],
    ],
  },
  {
    title: 'Read source files',
    when: 'Always available, inside your repositories only',
    tools: [['read_file, find_in_files', 'Open or search the code behind a link']],
  },
  {
    title: 'Memory',
    when: 'Reading always; saving unless turned off on the Memory page',
    tools: [
      ['memory_brief', 'What earlier sessions saved, in brief; agents call it first'],
      ['recall, context_for', 'Search memory, or get it for something before changing it'],
      ['remember, update_memory, forget', 'Save, correct or hide what was learned'],
    ],
  },
  {
    title: 'Check uncertain links',
    when: 'Only for workspaces ticked under AI link checks',
    tools: [
      ['uncertain_links', 'The links waiting for a check'],
      ['suggest_link, decide_link', 'Record a pick; it appears in the review queue for you'],
    ],
  },
  {
    title: 'Change files',
    when: 'Only when File changes allows it, and after you approve',
    tools: [['edit_file, create_file', 'Edit or add files in your repositories']],
  },
];

export function McpGuide() {
  return (
    <section className="mcp-guide" aria-labelledby="mcp-guide-heading">
      <h2 id="mcp-guide-heading">How the MCP connection works</h2>
      <p>
        MCP (Model Context Protocol) is how coding agents such as Claude Code call outside tools.
        LinkMap ships an MCP server: the agent starts <code>linkmap mcp</code> in the background
        when it needs the map, and stops it when the session ends. You don't have to keep this page
        or the LinkMap server open.
      </p>
      <ul className="mcp-facts">
        <li>
          It reads the same map you see here. Anything the agent records shows up in this window
          within a second or two.
        </li>
        <li>
          Started inside a workspace folder, it uses that workspace. Otherwise the agent picks one
          from <code>list_workspaces</code>.
        </li>
        <li>
          Nothing leaves your computer through LinkMap. The agent sends what it reads to its own
          model, under its own plan.
        </li>
      </ul>

      <h3>What you see in Claude Code</h3>
      <ul className="mcp-facts">
        <li>
          Replies about routes, links and dependencies include a small diagram, and a link that
          opens the same place in LinkMap while LinkMap is running.
        </li>
        <li>
          Before an agent edits a file or settles a link, LinkMap asks you in Claude Code. If the
          question can't be shown there, or you don't answer within five minutes, the change waits
          under Approvals in this app instead. Nothing changes until you approve it.
        </li>
      </ul>

      <h3>What an agent can do</h3>
      <div className="mcp-groups">
        {GROUPS.map((g) => (
          <div key={g.title} className="mcp-group">
            <div className="mcp-group-head">
              <strong>{g.title}</strong>
              <span className="muted">{g.when}</span>
            </div>
            <dl>
              {g.tools.map(([name, what]) => (
                <div key={name}>
                  <dt>
                    <code>{name}</code>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <p className="muted">
        There is also one prompt, <code>review_links</code>. The terminal version of Claude Code
        lists it as <code>/mcp__linkmap__review_links</code>; the VS Code chat may not list MCP
        prompts, so paste the plain request from the Claude Code tab there instead.
      </p>

      <h3>If it doesn't work</h3>
      <ol className="mcp-checks">
        <li>
          In a terminal, run <code>claude mcp get linkmap</code>. It should print the linkmap
          command. If it says no server was found, connect again in the Claude Code tab.
        </li>
        <li>
          In Claude Code, type <code>/mcp</code>. LinkMap should be listed as connected. If it
          failed, check that <code>node</code> is on your PATH.
        </li>
        <li>Picks don't appear? Tick the workspace in the AI link checks tab, then save.</li>
        <li>After updating LinkMap, start a new Claude Code session so it loads the new tools.</li>
      </ol>
    </section>
  );
}
