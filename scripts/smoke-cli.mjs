// Packs dist/linkmap, installs the tarball into an empty temp folder and runs it on
// fixtures/shop. Catches bundling problems unit tests cannot see (ADR-0005).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'linkmap');
const work = mkdtempSync(join(tmpdir(), 'linkmap-smoke-'));
// Run npm's JS entry with this Node, so no shell is needed on Windows.
const nodeDir = dirname(process.execPath);
const npmCli = [
  join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
].find((p) => existsSync(p));
if (!npmCli) throw new Error('Could not find npm next to this Node installation.');
const npm = (args, cwd) =>
  execFileSync(process.execPath, [npmCli, ...args], { cwd, encoding: 'utf8' });

try {
  npm(['pack', '--pack-destination', work], dist);
  const tarball = readdirSync(work).find((f) => f.endsWith('.tgz'));
  writeFileSync(join(work, 'package.json'), '{"name":"smoke","private":true}');
  npm(['install', '--no-audit', '--no-fund', join(work, tarball)], work);
  cpSync(join(root, 'fixtures', 'shop'), join(work, 'shop'), { recursive: true });

  const cli = join(work, 'node_modules', '@taprobana_studios', 'linkmap', 'linkmap.mjs');
  const linkmap = (...args) =>
    execFileSync(process.execPath, [cli, ...args], {
      cwd: work,
      encoding: 'utf8',
      stdio: 'pipe',
      // Keep the workspace list in the temp folder, not the real ~/.linkmap.
      env: { ...process.env, LINKMAP_HOME: join(work, 'home') },
    });

  linkmap('init', '--name', 'smoke');
  linkmap('add', 'shop/web', 'shop/api');
  const scan = linkmap('scan');
  console.log(scan.trim());
  const checks = [
    [/Indexed 12 file\(s\)/, 'indexes all 12 fixture files'],
    [/6 detected/, 'finds the 6 expected HTTP links'],
    [/1 unresolved/, 'leaves the external call unresolved'],
  ];
  const failed = checks.filter(([re]) => !re.test(scan));
  if (/error /.test(scan) || /ExperimentalWarning/.test(scan))
    failed.push([null, 'no errors or warnings']);
  if (!/endpoint GET \/api\/orders/.test(linkmap('show', 'GET /api/orders'))) {
    failed.push([null, 'show finds the endpoint']);
  }
  for (const [, name] of failed) console.error(`FAIL: ${name}`);
  if (failed.length) process.exit(1);
  console.log('Smoke test passed.');
} finally {
  rmSync(work, { recursive: true, force: true });
}
