import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the UI runs on Vite and proxies the API to `linkmap serve` (default port 4820).
// The daemon rejects foreign Origin/Host headers, so the proxy rewrites Host and drops Origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4820',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (req) => req.removeHeader('origin'));
        },
      },
    },
  },
  // Never inline assets as data: URLs; the daemon's CSP only allows same-origin files.
  build: { outDir: 'dist', sourcemap: true, assetsInlineLimit: 0 },
});
