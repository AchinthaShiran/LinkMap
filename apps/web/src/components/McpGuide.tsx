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
    when: 'Reading always; saving unless turned off in Workspace settings',
    tools: [
      ['memory_brief', 'What earlier sessions saved, in brief; agents call it first'],
      ['recall, context_for', 'Search memory, or get it for something before changing it'],
      ['remember, update_memory, forget', 'Save, correct or hide what was learned'],
    ],
  },
  {
    title: 'Check uncertain links',
    when: 'Only where Workspace settings allow AI checks',
    tools: [
      ['uncertain_links', 'The links waiting for a check'],
      ['suggest_link, decide_link', 'Record a pick; it appears in the review queue for you'],
    ],
  },
  {
    title: 'Change files',
    when: 'Only where Workspace settings allow it, and after you approve',
    tools: [['edit_file, create_file', 'Edit or add files in your repositories']],
  },
];

export function McpGuide() {
  return (
    <div className="mcp-guide">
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
      <ul className="mcp-facts">
        <li>
          Agents read the same map you see here, and what they record shows up in this window within
          a second or two. Replies include a small diagram and a link to the same place in LinkMap.
        </li>
        <li>
          Before an agent edits a file or settles a link, LinkMap asks you in the agent's chat. If
          it can't ask there, or you don't answer within five minutes, the change waits under
          Approvals. Nothing changes until you approve it.
        </li>
        <li>
          Nothing leaves your computer through LinkMap. The agent sends what it reads to its own
          model, under its own plan.
        </li>
      </ul>
      <details className="more-clients">
        <summary>If the agent doesn't see LinkMap</summary>
        <ol className="mcp-checks">
          <li>Check that LinkMap is running, unless you chose "Inside the agent".</li>
          <li>
            In Claude Code, type <code>/mcp</code>. LinkMap should be listed as connected. If it
            isn't, run <code>claude mcp get linkmap</code> and connect again if nothing is found.
          </li>
          <li>
            In VS Code, open the Command Palette and run "MCP: List Servers". Start linkmap if it is
            stopped.
          </li>
          <li>Picks don't appear? Allow AI checks in the workspace's settings.</li>
          <li>After updating LinkMap, reconnect the agent so it loads the new tools.</li>
        </ol>
      </details>
    </div>
  );
}
