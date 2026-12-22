import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The web tests render React components (TSX).
  esbuild: { jsx: 'automatic' },
  test: {
    testTimeout: 20_000,
    hookTimeout: 20_000,
    setupFiles: ['./vitest.setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['apps/*/test/**/*.test.ts', 'packages/**/test/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // Its own project, so React is loaded once, apart from the Node tests' module graph.
        extends: true,
        test: {
          name: 'web',
          include: ['apps/web/test/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          server: { deps: { inline: ['@testing-library/react', 'react', 'react-dom'] } },
        },
      },
    ],
  },
});
