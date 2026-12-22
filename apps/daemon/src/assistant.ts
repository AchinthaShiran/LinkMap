import { randomUUID } from 'node:crypto';
import {
  API_PREFIX,
  ApplyEditBody,
  type AssistantInfo,
  AssistantSettingsBody,
  ChatBody,
  type ChatEvent,
  CredentialsBody,
} from '@linkmap/api-contract';
import {
  type ChatMessage,
  CredentialStore,
  createProvider as defaultCreateProvider,
  knownEnvVars,
  type ModelProvider,
  mcpToolHost,
  type ProviderChoice,
  providers,
  runAgent,
  SettingsStore,
  systemPrompt,
} from '@linkmap/assistant';
import { applyEdit, createLinkMapMcpServer, type WorkspaceSource } from '@linkmap/mcp-server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { FastifyInstance } from 'fastify';
import { type AuditLog, auditToolCall } from './audit.js';
import { type ClaudeRunner, registerClaudeCode } from './claude-code.js';
import { type Launch, registerConsoleLogin } from './console-login.js';
import { webUrlFor } from './daemon-file.js';
import { externalServices } from './external.js';
import { type WorkspaceHub, WorkspaceMissing } from './hub.js';
import { registerLinkCheck } from './link-check.js';

export interface AssistantOptions {
  /** The audit trail for agent tool calls and AI spend. */
  audit?: AuditLog;
  /** Lasting MCP key, so Claude Code can be pointed at this running server. */
  mcpKey?: string;
  settings?: SettingsStore;
  credentials?: CredentialStore;
  /** Swappable for tests. */
  createProvider?: (choice: ProviderChoice) => ModelProvider;
  /** Starts `ant auth login`; swappable for tests. */
  launch?: Launch;
  /** Runs the Claude Code CLI; swappable for tests. */
  claude?: ClaudeRunner;
  /** Path of the packaged CLI, when LinkMap runs from it. */
  cliPath?: () => string | null;
}

const CHAT_BODY_LIMIT = 16 * 1024 * 1024;
const MCP_BODY_LIMIT = 4 * 1024 * 1024;
const MCP_SESSION_IDLE_MS = 30 * 60_000;
const MCP_MAX_SESSIONS = 50;

/** The MCP tools' view of the hub. `only` limits it to one workspace (the built-in chat). */
export function hubSource(
  hub: WorkspaceHub,
  settings: SettingsStore,
  only?: string,
): WorkspaceSource {
  const info = (id: string) => {
    const entry = hub.registry.get(id);
    if (!entry) throw new Error(`No workspace with id ${id}`);
    return { id: entry.id, name: entry.name, path: entry.path };
  };
  return {
    list: () =>
      hub.registry
        .list()
        .filter((e) => !only || e.id === only)
        .map((e) => {
          let missing = false;
          try {
            hub.get(e.id);
          } catch (error) {
            if (!(error instanceof WorkspaceMissing)) throw error;
            missing = true;
          }
          return { ...info(e.id), missing };
        }),
    open: (id) => {
      if (only && id !== only) throw new Error('This chat only covers its own workspace.');
      const { repo } = hub.get(id);
      return { info: { ...info(id), missing: false }, repo };
    },
    allowEdits: (id) => settings.read().allowEdits.includes(id),
    allowAiCheck: (id) => settings.read().linkCheck.allow.includes(id),
    notes: (id) => {
      if (only && id !== only) throw new Error('This chat only covers its own workspace.');
      return hub.get(id).notes;
    },
    memoryWritable: (id) => !settings.read().memoryReadOnly.includes(id),
    services: (id) => {
      if (only && id !== only) throw new Error('This chat only covers its own workspace.');
      return externalServices(hub.get(id).repo);
    },
    webUrl: (id, query) => webUrlFor(hub.registry.home, id, query),
  };
}

export async function registerAssistant(
  app: FastifyInstance,
  hub: WorkspaceHub,
  options: AssistantOptions = {},
): Promise<void> {
  const settings = options.settings ?? new SettingsStore(hub.registry.home);
  const cliPath =
    options.cliPath ??
    (() => (/linkmap\.mjs$/.test(process.argv[1] ?? '') ? (process.argv[1] as string) : null));
  const credentials = options.credentials ?? new CredentialStore(hub.registry.home, knownEnvVars);
  // Built per request, so saved values take effect without a restart.
  const makeProvider =
    options.createProvider ?? ((choice) => defaultCreateProvider(choice, credentials.env()));

  // ---- MCP over Streamable HTTP, behind the same token and host checks as the API ----
  // Clients that initialize get a session, so LinkMap can ask them questions mid-call (approvals
  // in the agent's chat). Requests without a session are served statelessly, as before.
  const sessions = new Map<
    string,
    { transport: StreamableHTTPServerTransport; close(): void; last: number }
  >();
  const makeServer = (agent: string) =>
    createLinkMapMcpServer({
      source: hubSource(hub, settings),
      editMode: 'direct',
      onToolCall: (c) =>
        auditToolCall(options.audit, c, c.client === 'unknown agent' ? agent : c.client),
    });
  const sweep = setInterval(() => {
    const idle = Date.now() - MCP_SESSION_IDLE_MS;
    for (const s of [...sessions.values()]) if (s.last < idle) s.close();
  }, 60_000);
  sweep.unref();
  app.addHook('onClose', async () => {
    clearInterval(sweep);
    for (const s of [...sessions.values()]) s.close();
  });

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: `${API_PREFIX}/mcp`,
    bodyLimit: MCP_BODY_LIMIT,
    handler: async (req, reply) => {
      const agent = String(req.headers['user-agent'] ?? '').split(/[\s/]/)[0] || 'agent';
      const sessionId = req.headers['mcp-session-id'];
      if (typeof sessionId === 'string') {
        const session = sessions.get(sessionId);
        if (!session) {
          // 404 tells the client to start a new session.
          return reply.code(404).send({
            jsonrpc: '2.0',
            error: { code: -32001, message: 'Session not found. Start a new one.' },
            id: null,
          });
        }
        session.last = Date.now();
        reply.hijack();
        await session.transport.handleRequest(req.raw, reply.raw, req.body);
        return;
      }
      if (req.method !== 'POST') {
        return reply
          .code(405)
          .header('Allow', 'POST')
          .send({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Method not allowed.' },
            id: null,
          });
      }
      if (isInitializeRequest(req.body)) {
        if (sessions.size >= MCP_MAX_SESSIONS) {
          const oldest = [...sessions.values()].sort((a, b) => a.last - b.last)[0];
          oldest?.close();
        }
        const server = makeServer(agent);
        let id: string | undefined;
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            id = sid;
            sessions.set(sid, {
              transport,
              last: Date.now(),
              close: () => {
                sessions.delete(sid);
                void transport.close();
                void server.close();
              },
            });
          },
        });
        transport.onclose = () => {
          if (id) sessions.delete(id);
        };
        await server.connect(transport);
        reply.hijack();
        await transport.handleRequest(req.raw, reply.raw, req.body);
        return;
      }
      // No session: a fresh server for this one request.
      const server = makeServer(agent);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      reply.hijack();
      reply.raw.on('close', () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    },
  });

  // ---- settings ----

  const info = async (host: string | undefined): Promise<AssistantInfo> => {
    const current = settings.read();
    const list = await Promise.all(
      providers().map(async (p) => {
        const status = await makeProvider({
          provider: p.id,
          model: current.models[p.id] ?? '',
        }).status();
        return {
          id: p.id,
          label: p.label,
          defaultModel: p.defaultModel,
          env: credentials.describe(p.env),
          ...status,
        };
      }),
    );
    return {
      settings: current,
      providers: list,
      mcpUrl: `http://${host ?? '127.0.0.1'}${API_PREFIX}/mcp`,
      mcpKey: options.mcpKey ?? null,
      cliPath: cliPath(),
    };
  };

  app.get(`${API_PREFIX}/assistant`, async (req) => info(req.headers.host));

  app.put(`${API_PREFIX}/assistant`, async (req) => {
    const body = AssistantSettingsBody.parse(req.body);
    const known = new Set(hub.registry.list().map((e) => e.id));
    const linkCheck = body.linkCheck
      ? { ...body.linkCheck, allow: body.linkCheck.allow.filter((id) => known.has(id)) }
      : settings.read().linkCheck;
    settings.write({
      ...body,
      allowEdits: body.allowEdits.filter((id) => known.has(id)),
      memoryReadOnly: (body.memoryReadOnly ?? settings.read().memoryReadOnly).filter((id) =>
        known.has(id),
      ),
      memoryQuiet: (body.memoryQuiet ?? settings.read().memoryQuiet).filter((id) => known.has(id)),
      docsOff: (body.docsOff ?? settings.read().docsOff).filter((id) => known.has(id)),
      linkCheck,
    });
    return info(req.headers.host);
  });

  app.put(`${API_PREFIX}/assistant/credentials`, async (req) => {
    const body = CredentialsBody.parse(req.body);
    try {
      credentials.update(body.values);
    } catch (error) {
      throw Object.assign(new Error((error as Error).message), { statusCode: 400 });
    }
    return info(req.headers.host);
  });

  registerLinkCheck(app, hub, settings, makeProvider, options.audit);
  registerConsoleLogin(app, options.launch);
  registerClaudeCode(
    app,
    cliPath,
    options.claude,
    options.mcpKey
      ? (host) => ({
          url: `http://${host ?? '127.0.0.1:4820'}${API_PREFIX}/mcp`,
          key: options.mcpKey as string,
        })
      : undefined,
  );

  // ---- chat ----

  app.post<{ Params: { ws: string } }>(
    `${API_PREFIX}/w/:ws/assistant/chat`,
    { bodyLimit: CHAT_BODY_LIMIT },
    async (req, reply) => {
      const { entry } = hub.get(req.params.ws);
      const body = ChatBody.parse(req.body);
      const current = settings.read();
      const provider = makeProvider({
        provider: current.provider,
        model: current.models[current.provider] ?? '',
      });
      const editsAllowed = current.allowEdits.includes(entry.id);

      const server = createLinkMapMcpServer({
        source: hubSource(hub, settings, entry.id),
        defaultWorkspace: entry.id,
        editMode: 'propose',
        onToolCall: (c) => auditToolCall(options.audit, c, 'LinkMap assistant', 'ai', entry.id),
      });
      const client = new Client({ name: 'linkmap-chat', version: '1' });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(a), client.connect(b)]);

      const abort = new AbortController();
      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Content-Type-Options': 'nosniff',
      });
      res.on('close', () => abort.abort());
      const send = (event: ChatEvent) => {
        if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
      };

      try {
        const status = await provider.status();
        if (!status.ready) {
          send({ type: 'error', message: [status.summary, ...status.problems].join(' ') });
          return;
        }
        for await (const event of runAgent({
          provider,
          tools: mcpToolHost(client),
          system: systemPrompt(entry.name, editsAllowed),
          messages: body.messages as ChatMessage[],
          signal: abort.signal,
        })) {
          send(event as ChatEvent);
        }
      } catch (error) {
        app.log.error(error);
        send({ type: 'error', message: 'The assistant stopped on an error. See the daemon log.' });
      } finally {
        await client.close().catch(() => {});
        await server.close().catch(() => {});
        res.end();
      }
    },
  );

  // ---- applying a proposed change, which the person clicked ----

  app.post<{ Params: { ws: string } }>(
    `${API_PREFIX}/w/:ws/assistant/apply`,
    { bodyLimit: MCP_BODY_LIMIT },
    async (req) => {
      const { entry, repo } = hub.get(req.params.ws);
      if (!settings.read().allowEdits.includes(entry.id)) {
        throw Object.assign(new Error('File edits are turned off for this workspace.'), {
          statusCode: 403,
        });
      }
      const body = ApplyEditBody.parse(req.body);
      const message = await applyEdit(repo.listProjects(), body).catch((error: Error) => {
        throw Object.assign(new Error(error.message), { statusCode: 409 });
      });
      return { message };
    },
  );
}
