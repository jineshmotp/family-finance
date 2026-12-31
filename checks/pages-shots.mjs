// Screenshots of the static sample version, for looking at. Run after npm run build:pages.
import { chromium } from 'playwright-core';
import { servePages } from './pages-server.mjs';
const out = process.argv[2] ?? 'screenshots/pages';
const site = await servePages();
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(
  ['light', 'dark'].flatMap(colorScheme =>
    [[375, 812], [768, 1024], [1440, 900]].map(async ([width, height]) => {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      for (const name of ['home', 'expenses', 'plan', 'start']) {
        await page.goto(site.url + (name === 'home' ? '#/' : `#/${name}`));
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${out}/${name}-${width}${colorScheme === 'dark' ? '-dark' : ''}.png` });
      }
    })
  )
);
await browser.close();
site.stop();
