// Tries the local test version (npm run dev must be running) as both test users, in two separate browsers.
// Adds one expense and removes it again.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const SITE = 'http://127.0.0.1:5235/';
const browser = await chromium.launch({ channel: 'chrome' });
const enter = async (n, who) => {
  const page = await (await browser.newContext({ viewport: { width: n === 1 ? 375 : 1440, height: 850 } })).newPage();
  page.setDefaultTimeout(10000);
  page.problems = [];
  page.on('pageerror', e => page.problems.push(String(e)));
  page.on('console', m => m.type() === 'error' && !/401/.test(m.text()) && page.problems.push(m.text()));
  await page.goto(SITE);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: `Test user ${n}, opens as ${who}` }).click();
  await page.locator('.viewer', { hasText: `Signed in as ${who}` }).waitFor();
  assert.match(await page.locator('.strip').innerText(), /Test version with sample figures. All changes saved./);
  return page;
};
const a = await enter(1, 'Jinesh');
const b = await enter(2, 'Keerthi');
const note = `Check ${Date.now()}`;
await a.locator('.nav-add').click();
await a.locator('.sheet .amount input').fill('12.50');
await a.locator('.sheet input[maxlength="80"]').fill(note);
await a.locator('.sheet .primary').click();
const started = Date.now();
await b.locator('.row', { hasText: note }).waitFor();
console.log(`Seen by the other person after ${((Date.now() - started) / 1000).toFixed(1)} s`);
await b.locator('.row', { hasText: note }).locator('.row-main').click();
await b.locator('.sheet .danger').click();
await a.locator('.row', { hasText: note }).waitFor({ state: 'detached' });
await a.getByRole('link', { name: 'Sign out' }).click();
await a.getByRole('heading', { name: 'Test sign-in' }).waitFor();
assert.equal((await a.request.get(`${SITE}api/state`)).status(), 401);
assert.deepEqual([a.problems, b.problems], [[], []]);
console.log('ok    local test version, both users');
await browser.close();
