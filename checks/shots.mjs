// Screenshots of every page at the three sizes in light and dark. Needs a built copy and Chrome.
import { chromium } from 'playwright-core';
import { startHousehold } from './household.mjs';
import { sampleFor } from './sample.mjs';
const out = process.argv[2] ?? 'screenshots';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const sample = await sampleFor(today);
const browser = await chromium.launch({ channel: 'chrome' });
const shoot = async ([width, height], colorScheme) => {
  const house = await startHousehold();
  await house.fill(sample);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 1000 ? 2 : 1, reducedMotion: 'reduce', colorScheme, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const page = await ctx.newPage();
  const save = name => page.screenshot({ path: `${out}/${name}-${width}${colorScheme === 'dark' ? '-dark' : ''}.png` });
  await page.goto(house.url);
  await page.getByRole('heading', { name: 'Please sign in' }).waitFor();
  await save('sign-in');
  await ctx.addCookies([{ name: 'who', value: 'jinesh', url: house.url }]);
  await page.reload();
  await page.locator('.shell').waitFor();
  for (const name of ['home', 'expenses', 'plan', 'start', 'backup']) {
    await page.goto(house.url + (name === 'home' ? '#/' : `#/${name}`));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    if (name === 'start') {
      await page.locator('#st-emergency').fill('75000');
      await page.locator('#st-family').fill('2000');
    }
    if (name === 'backup') {
      const file = { format: 'family-finance-backup', formatVersion: 1, savedAt: new Date().toISOString(), record: { ...sample, expenses: sample.expenses.slice(0, 30) } };
      await page.locator('#b-file').setInputFiles({ name: 'family-finance-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
      await page.locator('.compare').waitFor();
    }
    await save(name);
  }
  await page.goto(house.url + '#/');
  await page.locator('.nav-add').click();
  await page.keyboard.type('250');
  await page.waitForTimeout(150);
  await save('add');
  await page.keyboard.press('Escape');
  // Both change the newest expense, then the connection goes.
  const newest = sample.expenses.at(-1);
  const { body } = await house.api('/api/state', { as: 'keerthi' });
  await page.locator('.row-main').first().click();
  await house.api('/api/change', { as: 'keerthi', body: { id: 'shot', base: body.marks[`expense:${newest.id}`].version, op: { kind: 'expense.put', value: { ...newest, amount: 50000 } } } });
  await page.locator('.sheet .amount input').fill('700');
  await page.locator('.sheet .primary').click();
  await page.getByRole('button', { name: 'Show it' }).click();
  await page.waitForTimeout(150);
  await save('conflict');
  await page.getByRole('button', { name: 'Keep what is saved' }).click();
  house.mode = 'down';
  await page.locator('.row-main').first().click();
  await page.locator('.sheet .amount input').fill('250');
  await page.locator('.sheet .primary').click();
  await page.locator('.save-state', { hasText: 'No connection' }).waitFor();
  await page.waitForTimeout(150);
  await save('offline');
  house.mode = 'ok';
  await page.locator('.save-state', { hasText: 'All changes saved.' }).waitFor({ timeout: 20000 });
  await house.fill({ ...sample, startBalance: { emergency: 0, entertainment: 0, family: 0, other: 0 }, expenses: [] });
  await page.goto(house.url + '#/');
  await page.reload();
  await page.locator('.ask.first').waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(150);
  await save('first-visit');
  await ctx.close();
  await house.stop();
};
for (const scheme of ['light', 'dark']) await Promise.all([[375, 812], [768, 1024], [1440, 900]].map(size => shoot(size, scheme)));
await browser.close();
