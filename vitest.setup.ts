import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Tests must never read or write the user's real ~/.linkmap registry.
process.env.LINKMAP_HOME = mkdtempSync(join(tmpdir(), 'linkmap-test-home-'));

// Nor the user's Claude Console sign-in (`ant auth login`), which would make providers ready.
process.env.ANTHROPIC_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'linkmap-test-anthropic-'));
delete process.env.ANTHROPIC_PROFILE;
