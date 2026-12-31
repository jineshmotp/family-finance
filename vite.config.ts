import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Builds the site only. Wrangler serves it together with the data service.
export default defineConfig({
  define: { __SAMPLE_SITE__: 'false' },
  plugins: [react()],
  server: { host: '127.0.0.1' },
  test: { include: ['src/**/*.test.ts', 'worker/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 40_000 }
});
