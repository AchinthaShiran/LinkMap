import type { ScanResponse } from '@linkmap/api-contract';
import { linkWorkspace } from '@linkmap/linker';
import type { WorkspaceHandle } from './hub.js';

/** Indexes what changed and relinks. Only one scan runs per workspace; callers check `scanning`. */
export async function scanWorkspace(handle: WorkspaceHandle): Promise<ScanResponse> {
  const run = (async () => {
    const started = Date.now();
    const summary = await handle.indexer.indexAll();
    linkWorkspace(handle.repo);
    return { ...summary, durationMs: Date.now() - started };
  })();
  handle.scanning = run;
  try {
    return await run;
  } finally {
    handle.scanning = undefined;
  }
}
