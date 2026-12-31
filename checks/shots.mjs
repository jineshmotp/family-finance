// Screenshots of every page at the three sizes in light and dark. Needs the site running and Chrome.
import { chromium } from 'playwright-core';
const URL = process.env.SITE ?? 'http://127.0.0.1:5235/';
const out = process.argv[2] ?? 'screenshots';
const browser = await chromium.launch({ channel: 'chrome' });
const shoot = async ([width, height], colorScheme) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 1000 ? 2 : 1, reducedMotion: 'reduce', colorScheme, locale: 'en-IN' });
  const page = await ctx.newPage();
  const save = name => page.screenshot({ path: `${out}/${name}-${width}${colorScheme === 'dark' ? '-dark' : ''}.png` });
  for (const [name, hash] of [['home', '#/'], ['expenses', '#/expenses'], ['plan', '#/plan']]) {
    await page.goto(URL + hash);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await save(name);
  }
  await page.goto(URL + '#/');
  await page.locator('.nav-add').click();
  await page.keyboard.type('250');
  await page.waitForTimeout(150);
  await save('add');
  await ctx.close();
};
for (const scheme of ['light', 'dark']) await Promise.all([[375, 812], [768, 1024], [1440, 900]].map(size => shoot(size, scheme)));
await browser.close();
