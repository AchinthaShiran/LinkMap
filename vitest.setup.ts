import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Tests must never read or write the user's real ~/.linkmap registry.
process.env.LINKMAP_HOME = mkdtempSync(join(tmpdir(), 'linkmap-test-home-'));
