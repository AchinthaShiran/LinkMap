import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { WorkspaceApi } from './api';

const RETRY_MS = 3000;
const NOTE_MS = 5000;

/**
 * Keeps a workspace's views current while agents such as Claude Code change it over MCP.
 * Returns a short note to show after an outside change, or null.
 */
export function useLiveChanges(api: WorkspaceApi, key: readonly unknown[]): string | null {
  const client = useQueryClient();
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let hide: ReturnType<typeof setTimeout> | undefined;
    const refresh = () =>
      Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['workspaces'] }),
      ]);
    let first = true;
    const run = async () => {
      while (!abort.signal.aborted) {
        try {
          await api.changes((event) => {
            if (event.type === 'ready') {
              // After a reconnect, catch up on anything missed while away.
              if (!first) void refresh();
              first = false;
              return;
            }
            void refresh();
            if (event.external) {
              setNote('Updated by a connected agent');
              clearTimeout(hide);
              hide = setTimeout(() => setNote(null), NOTE_MS);
            }
          }, abort.signal);
        } catch {
          // Daemon restarting or the network dropped; try again shortly.
        }
        if (!abort.signal.aborted) await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    };
    void run();
    return () => {
      abort.abort();
      clearTimeout(hide);
    };
  }, [api, client, key]);

  return note;
}
