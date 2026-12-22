// Builds the distributable CLI: dist/linkmap/{linkmap.mjs, wasm/, web/, package.json}. See ADR-0005.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'linkmap');
const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const sdkRequire = createRequire(join(root, 'packages/plugin-sdk/package.json'));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'wasm'), { recursive: true });

await build({
  entryPoints: [join(root, 'apps/cli/src/main.ts')],
  outfile: join(out, 'cli.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: false,
  // No source maps in the package: they doubled its size and are not needed to run it.
  sourcemap: false,
  legalComments: 'external',
  banner: {
    // Bundled CommonJS dependencies call require(); give them one.
    js: [
      "import { createRequire as __cr } from 'node:module';",
      "import { dirname as __dn } from 'node:path';",
      "import { fileURLToPath as __fu } from 'node:url';",
      'const require = __cr(import.meta.url);',
      'const __filename = __fu(import.meta.url);',
      'const __dirname = __dn(__filename);',
    ].join('\n'),
  },
  logLevel: 'warning',
});

const silencer = (
  await transform(readFileSync(join(root, 'apps/cli/src/silence-warnings.ts'), 'utf8'), {
    loader: 'ts',
    format: 'esm',
  })
).code;

// Entry point. ESM evaluates every static import (including node:sqlite) before module code,
// so the warning filter must be installed here, before the bundle is loaded.
writeFileSync(
  join(out, 'linkmap.mjs'),
  `#!/usr/bin/env node
${silencer}
const { run } = await import('./cli.mjs');
process.exitCode = await run(process.argv.slice(2), process.cwd(), (line = '') => console.log(line));
`,
);

for (const file of [
  'web-tree-sitter/tree-sitter.wasm',
  'tree-sitter-wasms/out/tree-sitter-typescript.wasm',
  'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
  'tree-sitter-wasms/out/tree-sitter-python.wasm',
  'tree-sitter-wasms/out/tree-sitter-kotlin.wasm',
  'tree-sitter-wasms/out/tree-sitter-java.wasm',
]) {
  cpSync(sdkRequire.resolve(file), join(out, 'wasm', file.split('/').pop()));
}

const webDist = join(root, 'apps/web/dist');
execSync('pnpm --filter @linkmap/web build', { cwd: root, stdio: 'inherit' });
cpSync(webDist, join(out, 'web'), { recursive: true, filter: (src) => !src.endsWith('.map') });
for (const doc of ['README.md', 'LICENSE', 'NOTICE']) {
  if (existsSync(join(root, doc))) cpSync(join(root, doc), join(out, doc));
}

writeFileSync(
  join(out, 'package.json'),
  `${JSON.stringify(
    {
      // 'linkmap' is taken on npm; the command is still `linkmap`.
      name: '@taprobana_studios/linkmap',
      version: rootPkg.version,
      description:
        'See how your repositories connect: frontend calls to backend handlers, with evidence.',
      type: 'module',
      bin: { linkmap: './linkmap.mjs' },
      engines: { node: '>=22.13' },
      files: [
        'linkmap.mjs',
        'cli.mjs',
        'cli.mjs.LEGAL.txt',
        'wasm',
        'web',
        'README.md',
        'LICENSE',
        'NOTICE',
      ],
      ...(rootPkg.license ? { license: rootPkg.license } : {}),
      ...(rootPkg.homepage ? { homepage: rootPkg.homepage } : {}),
      ...(rootPkg.repository ? { repository: rootPkg.repository } : {}),
      ...(rootPkg.bugs ? { bugs: rootPkg.bugs } : {}),
    },
    null,
    2,
  )}\n`,
);
console.log(`Built ${out}`);
