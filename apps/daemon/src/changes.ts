import { API_PREFIX, type ChangeEvent } from '@linkmap/api-contract';
import type { FastifyInstance } from 'fastify';
import type { WorkspaceHub } from './hub.js';

const POLL_MS = 1000;
const HEARTBEAT_MS = 25_000;

/**
 * GET streams `changed` events whenever the workspace database changes, including writes by
 * another process such as `linkmap mcp` started by Claude Code. The page refreshes on each.
 */
export function registerChanges(app: FastifyInstance, hub: WorkspaceHub, pollMs = POLL_MS): void {
  app.get<{ Params: { ws: string } }>(`${API_PREFIX}/w/:ws/changes`, async (req, reply) => {
    const handle = hub.get(req.params.ws);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff',
    });
    const send = (event: ChangeEvent) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    send({ type: 'ready' });

    let last = handle.repo.changeMark();
    const poll = setInterval(() => {
      // A scan here reports its own progress; announce its result once it ends.
      if (handle.scanning) return;
      let mark: string;
      try {
        mark = handle.repo.changeMark();
      } catch {
        res.end();
        return;
      }
      if (mark === last) return;
      const external = mark.split(':')[0] !== last.split(':')[0];
      last = mark;
      send({ type: 'changed', external });
    }, pollMs);
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(': keep-alive\n\n');
    }, HEARTBEAT_MS);
    res.on('close', () => {
      clearInterval(poll);
      clearInterval(heartbeat);
    });
  });
}
