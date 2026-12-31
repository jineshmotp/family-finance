import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { rm, writeFile } from 'node:fs/promises';

// The static sample version for GitHub Pages: invented figures, no service, no sign-in.
// The real site is built by vite.config.ts, which fixes __SAMPLE_SITE__ to false.
const OUT = 'dist-pages';

const forPages: Plugin = {
  name: 'for-pages',
  // GitHub Pages cannot send our headers, so the page carries the rule itself. It may connect to nothing at all.
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'"
      }
    },
    { tag: 'meta', injectTo: 'head-prepend', attrs: { name: 'referrer', content: 'no-referrer' } }
  ],
  async closeBundle() {
    await rm(`${OUT}/_headers`, { force: true });
    await writeFile(`${OUT}/.nojekyll`, '');
  }
};

export default defineConfig({
  base: '/family-finance/',
  define: { __SAMPLE_SITE__: 'true' },
  plugins: [react(), forPages],
  build: { outDir: OUT, emptyOutDir: true }
});
