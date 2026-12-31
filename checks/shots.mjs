// Screenshots of every page at the three sizes, in parallel. Needs the dev server on 5235 and Chrome.
import { chromium } from 'playwright-core';
const URL = process.env.SITE ?? 'http://127.0.0.1:5235/';
const out = process.argv[2] ?? 'screenshots';
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all([[375, 812], [768, 1024], [1440, 900]].map(async ([width, height]) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 1000 ? 2 : 1, reducedMotion: 'reduce', hasTouch: width < 1000 });
  const page = await ctx.newPage();
  for (const [name, hash] of [['home', '#/'], ['expenses', '#/expenses'], ['plan', '#/plan']]) {
    await page.goto(URL + hash);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${name}-${width}.png` });
  }
  await page.goto(URL + '#/');
  await page.locator('.nav-add').click();
  await page.keyboard.type('250');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/add-${width}.png` });
  await ctx.close();
}));
await browser.close();
