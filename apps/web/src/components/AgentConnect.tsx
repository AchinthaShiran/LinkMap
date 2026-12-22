import { useState } from 'react';
import { AGENT_INSTRUCTIONS, setupPrompt, vscodeMcpConfig } from '../agent-instructions';
import { ClaudeCodeConnect, ReviewSteps } from './ClaudeCodeSetup';
import { McpGuide } from './McpGuide';
import { Snippet } from './SettingsFields';

type Client = 'vscode' | 'cursor' | 'claude' | 'stdio';

const CLIENTS: { id: Client; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'vscode', label: 'VS Code (Copilot)' },
  { id: 'cursor', label: 'Cursor, Windsurf, others' },
  { id: 'stdio', label: 'Inside the agent (stdio)' },
];

/** Connecting any agent, Claude Code included: pick the client, copy its config, then add the usage guide. */
export function AgentConnect(props: {
  mcpUrl: string;
  mcpKey: string | null | undefined;
  cliPath: string | null | undefined;
  allowed: boolean;
}) {
  const { mcpUrl, mcpKey, cliPath } = props;
  const [client, setClient] = useState<Client>('claude');
  const auth = `Bearer ${mcpKey ?? '<start LinkMap with linkmap serve to get a key>'}`;
  const http = JSON.stringify(
    { mcpServers: { linkmap: { type: 'http', url: mcpUrl, headers: { Authorization: auth } } } },
    null,
    2,
  );
  const command = cliPath ? `node "${cliPath}" mcp` : 'linkmap mcp';
  const stdio = JSON.stringify(
    {
      mcpServers: {
        linkmap: cliPath
          ? { command: 'node', args: [cliPath, 'mcp'] }
          : { command: 'linkmap', args: ['mcp'] },
      },
    },
    null,
    2,
  );

  return (
    <ol className="guide">
      <li className="guide-step" data-state="current">
        <span className="n">1</span>
        <h2>Add LinkMap to your agent</h2>
        <div className="body">
          <Snippet
            label="Quickest: paste this into your agent's chat"
            text={setupPrompt(mcpUrl, auth)}
            note="The agent adds LinkMap to its MCP config and writes the instructions file (CLAUDE.md, AGENTS.md or copilot-instructions.md) itself. Or set it up by hand below."
          />
          <fieldset className="segmented">
            <legend className="visually-hidden">Your agent</legend>
            {CLIENTS.map((c) => (
              <label key={c.id} className={client === c.id ? 'on' : ''}>
                <input
                  type="radio"
                  name="mcp-client"
                  checked={client === c.id}
                  onChange={() => setClient(c.id)}
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          {client === 'vscode' ? (
            <Snippet
              label="Save as .vscode/mcp.json in your project"
              text={vscodeMcpConfig(mcpUrl, auth)}
              note="Then open Copilot Chat in Agent mode. LinkMap's tools appear under the tools button."
            />
          ) : client === 'cursor' ? (
            <Snippet
              label="Add to the agent's MCP config (.mcp.json, Cursor or Windsurf settings)"
              text={http}
            />
          ) : client === 'claude' ? (
            <>
              <ClaudeCodeConnect />
              <Snippet
                label="Or run in a terminal"
                text={`claude mcp add --scope user --transport http linkmap ${mcpUrl} --header "Authorization: ${auth}"`}
              />
            </>
          ) : (
            <>
              <Snippet label="Claude Code" text={`claude mcp add linkmap -- ${command}`} />
              <Snippet
                label="Other clients"
                text={stdio}
                note="The agent starts its own copy of LinkMap. It keeps the version it started with until the agent restarts, and works without the LinkMap server running."
              />
            </>
          )}
          {client !== 'stdio' && (
            <p className="muted">
              {mcpKey
                ? 'The agent talks to this running LinkMap, so updates and settings apply without reconfiguring it. The key opens only the MCP endpoint and stays the same across restarts. Keep it private.'
                : 'This key changes each time LinkMap starts. Start LinkMap with linkmap serve for a lasting one.'}
            </p>
          )}
        </div>
      </li>
      <li className="guide-step" data-state="current">
        <span className="n">2</span>
        <h2>Tell it when to use LinkMap</h2>
        <div className="body">
          <p className="muted">
            LinkMap sends these instructions to every agent that connects. Some clients, including
            some Copilot setups, ignore them; paste the text into CLAUDE.md, AGENTS.md or
            .github/copilot-instructions.md for those.
          </p>
          <Snippet label="Instructions for agents" text={AGENT_INSTRUCTIONS} />
        </div>
      </li>
      <li className="guide-step" data-state="current">
        <span className="n">3</span>
        <h2>What agents can do</h2>
        <div className="body">
          <McpGuide />
        </div>
      </li>
      <ReviewSteps allowed={props.allowed} first={4} />
    </ol>
  );
}
