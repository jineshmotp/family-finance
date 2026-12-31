import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// host 127.0.0.1: reachable from this Mac only.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5235, strictPort: true },
  preview: { host: '127.0.0.1', port: 5235, strictPort: true },
  test: { include: ['src/**/*.test.ts'] }
});
