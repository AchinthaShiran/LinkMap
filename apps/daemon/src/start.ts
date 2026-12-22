import type { AddressInfo } from 'node:net';
import type { GraphRepository } from '@linkmap/domain';
import type { Indexer } from '@linkmap/indexer';
import { generateToken } from './security.js';
import { allowHostsFor, createServer } from './server.js';

export interface RunningDaemon {
  url: string;
  /** URL with the session token in the fragment; open this in a browser. */
  openUrl: string;
  token: string;
  close(): Promise<void>;
}

/** Starts the daemon on the loopback interface only. Port 0 picks a free port. */
export async function startDaemon(options: {
  repository: GraphRepository;
  indexer: Indexer;
  port?: number;
  webRoot?: string;
  logger?: boolean;
}): Promise<RunningDaemon> {
  const token = generateToken();
  const allowedHosts: string[] = [];
  const app = await createServer({ ...options, token, allowedHosts });
  await app.listen({ host: '127.0.0.1', port: options.port ?? 0 });
  const { port } = app.server.address() as AddressInfo;
  allowedHosts.push(...allowHostsFor(port));
  const url = `http://127.0.0.1:${port}`;
  return { url, openUrl: `${url}/#token=${token}`, token, close: () => app.close() };
}
