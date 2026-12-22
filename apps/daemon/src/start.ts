import type { AddressInfo } from 'node:net';
import { removeDaemonFile, writeDaemonFile } from './daemon-file.js';
import type { WorkspaceHub } from './hub.js';
import { readOrCreateMcpKey } from './mcp-key.js';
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
  const mcpKey = readOrCreateMcpKey(options.hub.registry.home);
  const app = await createServer({ ...options, token, mcpKey, allowedHosts });
  await app.listen({ host: '127.0.0.1', port: options.port ?? 0 });
  const { port } = app.server.address() as AddressInfo;
  allowedHosts.push(...allowHostsFor(port));
  const url = `http://127.0.0.1:${port}`;
  const home = options.hub.registry.home;
  writeDaemonFile(home, { url, token });
  const cleanUp = () => removeDaemonFile(home);
  process.once('exit', cleanUp);
  // Ctrl+C ends the process without an 'exit' cleanup otherwise.
  const onSignal = () => {
    cleanUp();
    process.exit(130);
  };
  if (process.listenerCount('SIGINT') === 0) process.once('SIGINT', onSignal);
  return {
    url,
    openUrl: (ws) => `${url}/${ws ? `w/${ws}` : ''}#token=${token}`,
    token,
    close: async () => {
      cleanUp();
      process.off('exit', cleanUp);
      process.off('SIGINT', onSignal);
      await app.close();
    },
  };
}
