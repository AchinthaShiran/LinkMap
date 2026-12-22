import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The web tests render React components (TSX).
  esbuild: { jsx: 'automatic' },
  test: {
    include: [
      'apps/*/test/**/*.test.ts',
      'apps/web/test/**/*.test.tsx',
      'packages/**/test/**/*.test.ts',
    ],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // One React for the app and the testing library.
    server: { deps: { inline: ['@testing-library/react', 'react', 'react-dom'] } },
    setupFiles: ['./vitest.setup.ts'],
  },
});
