import { API_PREFIX, type LinkCheckEvent, type LinkCheckStatus } from '@linkmap/api-contract';
import type { ModelProvider, ProviderChoice, SettingsStore } from '@linkmap/assistant';
import { currentMonth, estimateRun, runLinkCheck, uncertainCalls } from '@linkmap/link-check';
import type { FastifyInstance } from 'fastify';
import type { AuditLog } from './audit.js';
import type { WorkspaceHub } from './hub.js';

/** GET: what a check would cost. POST: runs it and streams progress as server-sent events. */
export function registerLinkCheck(
  app: FastifyInstance,
  hub: WorkspaceHub,
  settings: SettingsStore,
  makeProvider: (choice: ProviderChoice) => ModelProvider,
  audit?: AuditLog,
): void {
  const route = `${API_PREFIX}/w/:ws/ai-check`;

  app.get<{ Params: { ws: string } }>(route, async (req): Promise<LinkCheckStatus> => {
    const { entry, repo } = hub.get(req.params.ws);
    const { linkCheck } = settings.read();
    const provider = makeProvider({ provider: linkCheck.provider, model: linkCheck.model });
    const status = await provider.status();
    const eligible = uncertainCalls(repo);
    const chosen = eligible.slice(0, linkCheck.maxCallsPerRun);
    const usage = repo.aiUsage(currentMonth());
    return {
      allowed: linkCheck.allow.includes(entry.id),
      eligible: eligible.length,
      willCheck: chosen.length,
      estimatedTokens: Math.min(estimateRun(chosen), linkCheck.maxTokensPerRun),
      usedThisMonth: usage.inputTokens + usage.outputTokens,
      limits: {
        maxCallsPerRun: linkCheck.maxCallsPerRun,
        maxTokensPerRun: linkCheck.maxTokensPerRun,
        monthlyTokens: linkCheck.monthlyTokens,
      },
      provider: {
        label: provider.label,
        model: provider.model,
        ready: status.ready,
        summary: status.summary,
      },
    };
  });

  app.post<{ Params: { ws: string } }>(route, async (req, reply) => {
    const handle = hub.get(req.params.ws);
    const { linkCheck } = settings.read();
    if (!linkCheck.allow.includes(handle.entry.id)) {
      throw Object.assign(new Error('AI link checks are turned off for this workspace.'), {
        statusCode: 403,
      });
    }
    if (handle.scanning) {
      throw Object.assign(new Error('Wait for the scan to finish.'), { statusCode: 409 });
    }
    const provider = makeProvider({ provider: linkCheck.provider, model: linkCheck.model });
    const status = await provider.status();
    if (!status.ready) {
      throw Object.assign(new Error([status.summary, ...status.problems].join(' ')), {
        statusCode: 409,
      });
    }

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
    const send = (event: LinkCheckEvent) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    // The check writes to the same database as a scan, so it holds the scan slot while it runs.
    let finish: () => void = () => {};
    handle.scanning = new Promise<void>((resolve) => {
      finish = resolve;
    });
    try {
      for await (const event of runLinkCheck({
        repo: handle.repo,
        provider,
        limits: linkCheck,
        signal: abort.signal,
      })) {
        send(event);
        if (event.type === 'done') {
          audit?.record({
            actorKind: 'ai',
            actor: `${provider.label} ${provider.model}`.trim(),
            action: 'ai.link_check',
            workspace: req.params.ws,
            target: null,
            detail: {
              checked: event.checked,
              suggested: event.suggested,
              none: event.none,
              tokens: event.tokens,
            },
          });
        }
      }
    } catch (error) {
      app.log.error(error);
      send({ type: 'error', message: 'The check stopped on an error. See the daemon log.' });
    } finally {
      handle.scanning = undefined;
      finish();
      res.end();
    }
  });
}
