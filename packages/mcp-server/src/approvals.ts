import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { GraphRepository, PendingAction } from '@linkmap/domain';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/** How long Claude Code may leave an approval question open before it waits in LinkMap. */
export const ASK_TIMEOUT_MS = 5 * 60_000;

export type Answer = 'approve' | 'decline' | 'unanswered';

/**
 * The tool call being handled. A question tied to it travels on that call's own response
 * stream, which every Streamable HTTP client reads; untied, it would need the separate GET
 * stream that many clients (and the plugin bridge) never open.
 */
export const toolCall = new AsyncLocalStorage<{ requestId?: string | number }>();

/**
 * Asks the person in their MCP client (Claude Code shows it in the chat). Clients without
 * elicitation, a dismissed question or no answer in time all count as unanswered.
 */
export async function askInClient(server: McpServer, message: string): Promise<Answer> {
  if (!server.server.getClientCapabilities()?.elicitation) return 'unanswered';
  try {
    const result = await server.server.elicitInput(
      { message, requestedSchema: { type: 'object', properties: {} } },
      { timeout: ASK_TIMEOUT_MS, relatedRequestId: toolCall.getStore()?.requestId },
    );
    if (result.action === 'accept') return 'approve';
    if (result.action === 'decline') return 'decline';
    return 'unanswered';
  } catch {
    return 'unanswered';
  }
}

export interface Approval {
  kind: PendingAction['kind'];
  summary: string;
  /** The change in full, shown with the question. */
  detail: string;
  payload: Record<string, unknown>;
  run(): string | Promise<string>;
}

/** Runs the action once approved in the client, or leaves it waiting in LinkMap. */
export async function withApproval(
  server: McpServer,
  repo: GraphRepository,
  action: Approval,
  openLink: string,
): Promise<string> {
  const answer = await askInClient(
    server,
    `LinkMap: ${action.summary}\n\n${action.detail}\n\nApprove to go ahead, or decline to leave everything as it is.`,
  );
  if (answer === 'approve') return action.run();
  if (answer === 'decline') {
    return `The user declined: ${action.summary}. Nothing changed. Ask them what they would like instead.`;
  }
  repo.addPendingAction({
    id: randomUUID(),
    kind: action.kind,
    summary: action.summary,
    payload: action.payload,
    requestedBy: server.server.getClientVersion()?.name ?? 'an MCP agent',
    createdAt: new Date().toISOString(),
  });
  return [
    `Waiting for approval in LinkMap: ${action.summary}. Nothing has changed yet.`,
    openLink,
    'Tell the user it is waiting in the Approvals list, then carry on with other work; do not retry it.',
  ].join('\n');
}

/** A short excerpt of text for an approval question. */
export function excerpt(text: string, max = 1200): string {
  return text.length > max
    ? `${text.slice(0, max)}\n… (${text.length - max} more characters)`
    : text;
}
