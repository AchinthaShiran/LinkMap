import type { AddressInfo } from 'node:net';
import type { WorkspaceHub } from './hub.js';
import { generateToken } from './security.js';
import { allowHostsFor, createServer } from './server.js';

export interface RunningDaemon {
  url: string;
  /** Link with the session token in the fragment; open this in a browser. */
  openUrl(workspaceId?: string): string;
  token: string;
  close(): Promise<void>;
}

/** Starts the daemon on the loopback interface only. Port 0 picks a free port. */
export async function startDaemon(options: {
  hub: WorkspaceHub;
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
  return {
    url,
    openUrl: (ws) => `${url}/${ws ? `w/${ws}` : ''}#token=${token}`,
    token,
    close: () => app.close(),
  };
}
