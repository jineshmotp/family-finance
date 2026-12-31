// Run with: npm run check
// Clicks through the built site as the two test people. Every flow has its own household and database.
// Totals are compared with sums done by hand. Four flows run at a time.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startHousehold } from './household.mjs';
import { servePages } from './pages-server.mjs';
import { pagesFlows } from './pages-flows.mjs';
import { sampleFor } from './sample.mjs';
/** With --pages: the static sample version. It runs the flows that need no service, and its own. */
const PAGES = process.argv.includes('--pages');
const NOW = new Date('2026-12-31T12:00:00');
const sample = await sampleFor('2026-12-31');
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;

/** A household on its first day. */
const EMPTY = startMonth => ({
  startMonth, startBalance: { emergency: 0, entertainment: 0, family: 0, other: 0 }, expenses: [], moves: [],
  plans: [{ ...sample.plans[0], from: startMonth, salaries: { jinesh: 0, keerthi: 0 }, fixedCosts: [], everydayEssentials: 0 }]
});

/** A separate browser for each call, signed in as one of the two people. */
const opener = house => async (size, { who = 'jinesh', loads = true, networkErrors = false, ...opts } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: size, height: size < 800 ? 812 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Asia/Kolkata', ...opts });
  if (who && !PAGES) await ctx.addCookies([{ name: 'who', value: who, url: house.url }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: NOW });
  page.site = house.url;
  page.problems = [];
  const expected = m => networkErrors && /Failed to load resource/.test(m);
  page.on('console', m => ['error', 'warning'].includes(m.type()) && !expected(m.text()) && page.problems.push(m.text()));
  page.on('pageerror', e => page.problems.push(String(e)));
  await page.goto(house.url);
  if (loads) await page.locator('.shell').waitFor();
  return page;
};
const status = page => page.locator('.save-state');
const isStatus = (page, text) => status(page).filter({ hasText: text }).waitFor();
const saved = page => isStatus(page, 'All changes saved.');
const add = async (page, amount, note) => {
  await page.locator('.nav-add').click();
  await page.locator('.sheet .amount input').fill(amount);
  await page.locator('.sheet input[maxlength="80"]').fill(note);
  await page.locator('.sheet .fund-pick .family').click();
  await page.locator('.sheet .primary').click();
};
const row = (page, text) => page.locator('.row', { hasText: text });
/** Changes an amount through the edit sheet. */
const edit = async (page, text, amount, { save = true } = {}) => {
  await row(page, text).locator('.row-main').click();
  await page.locator('.sheet .amount input').fill(amount);
  if (save) await page.locator('.sheet .primary').click();
};
const tin = (page, id) => page.locator(`[data-tin=${id}] .tin-left`).innerText();
const big = page => page.locator('.big .counter__sr').innerText();
const toast = page => page.locator('.swipe-toast__title').innerText();
const plan = async page => { await page.goto(page.site + '#/plan'); await page.locator('.plan').waitFor(); };
const share = (page, name) => page.locator('.plan-out dl > div', { hasText: name }).locator('dd').innerText();

const flows = {
  async 'phone: add, undo, edit, delete, reload'(open, house) {
    const p = await open(375);
    assert.equal(await big(p), '₹26,234.50');
    await p.locator('.nav-add').click();
    await p.keyboard.type('250.75');
    await p.locator('.sheet .recent button', { hasText: 'Groceries' }).click();
    await p.locator('.sheet .primary', { hasText: 'Add ₹250.75 to Family' }).click();
    assert.equal(await toast(p), 'Added ₹250.75 to Family');
    assert.equal(await tin(p, 'family'), '₹12,023.75 left'); // 12,274.50 − 250.75
    assert.equal(await big(p), '₹25,983.75');
    await p.getByRole('button', { name: 'Undo' }).click();
    assert.equal(await big(p), '₹26,234.50');
    await p.goto(p.site + '#/expenses');
    await p.locator('.row-main', { hasText: 'Milk and bread' }).click();
    assert.equal(await p.locator('.sheet .amount input').inputValue(), '420');
    await p.locator('.sheet .amount input').fill('1,420');
    await p.locator('.sheet .fund-pick .other').click();
    await p.getByRole('button', { name: 'Save changes' }).click();
    assert.match(await p.locator('.page-head').innerText(), /₹41,415.50 in 14 expenses/);
    await p.reload();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'family'), '₹12,694.50 left'); // +420
    assert.equal(await tin(p, 'other'), '₹13,690 left'); // 15,110 − 1,420
    await p.goto(p.site + '#/expenses');
    await p.locator('.row-main', { hasText: 'Milk and bread' }).click();
    await p.locator('.sheet .danger').click();
    assert.match(await p.locator('.page-head').innerText(), /₹39,995.50 in 13 expenses/);
    return p;
  },
  async 'phone: swipe a row, then tap Delete'(open, house) {
    const p = await open(375, { hasTouch: true });
    await p.goto(p.site + '#/expenses');
    await p.locator('.page-head').waitFor(); // Home has rows too
    // Clear of the floating bar, as a thumb would have it
    await p.locator('.row').first().evaluate(e => e.scrollIntoView({ block: 'center' }));
    const box = await p.locator('.row').first().boundingBox();
    await p.mouse.move(box.x + 320, box.y + 30);
    await p.mouse.down();
    for (let x = 310; x > 10; x -= 20) await p.mouse.move(box.x + x, box.y + 30);
    await p.mouse.up();
    assert.equal(await p.locator('.sheet').count(), 0); // a swipe must not open the row
    await p.locator('.row').first().locator('.swipe-row__action').click();
    await p.locator('.swipe-toast__title').waitFor();
    assert.equal(await toast(p), 'Deleted ₹420 from Family');
    assert.equal(await p.locator('.sheet').count(), 0);
    await p.getByRole('button', { name: 'Undo' }).click();
    assert.match(await p.locator('.page-head').innerText(), /₹40,415.50 in 14/);
    return p;
  },
  async 'filters add up'(open, house) {
    const p = await open(768);
    await p.goto(p.site + '#/expenses?fund=entertainment&month=2026-12');
    assert.match(await p.locator('.page-head').innerText(), /₹9,450 in 3/);
    await p.getByRole('radio', { name: 'Keerthi' }).last().click();
    assert.match(await p.locator('.page-head').innerText(), /₹5,600 in 1/);
    await p.locator('.chips button').nth(1).click();
    await p.locator('#f-month').selectOption('all');
    await p.locator('#f-text').fill('groc');
    assert.match(await p.locator('.page-head').innerText(), /₹30,930 in 6/); // 5200+4900+5400+5100+5350+4980
    await p.locator('#f-text').fill('zzz');
    await p.getByRole('button', { name: 'Clear filters' }).click();
    assert.match(await p.locator('.page-head').innerText(), /in 40 expenses/);
    return p;
  },
  async 'text is readable in both themes'(open, house) {
    let last;
    for (const colorScheme of ['light', 'dark']) {
      const p = await open(375, { colorScheme });
      for (const h of ['#/', '#/expenses', '#/plan', '#/start', '#/backup']) {
        await p.goto(p.site + h);
        await p.waitForTimeout(100);
        const low = await p.evaluate(() => {
          const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const rgba = v => (c.clearRect(0, 0, 1, 1), (c.fillStyle = v), c.fillRect(0, 0, 1, 1), [...c.getImageData(0, 0, 1, 1).data]);
          const lum = v => v.slice(0, 3).map(n => ((n /= 255) <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)).reduce((s, n, i) => s + n * [0.2126, 0.7152, 0.0722][i], 0);
          const bad = [];
          for (const el of document.querySelectorAll('main *, .strip, .viewer *')) {
            if (![...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !el.checkVisibility({ visibilityProperty: true })) continue;
            if (el.closest('.rubber-segment, .swipe-row__toggle, :disabled, script')) continue;
            let up = el, bg = [0, 0, 0, 0];
            while (up && bg[3] < 255) (bg = rgba(getComputedStyle(up).backgroundColor)), (up = up.parentElement);
            const [a, b] = [lum(rgba(getComputedStyle(el).color)), lum(bg)].sort((x, y) => y - x);
            if ((a + 0.05) / (b + 0.05) < 4.5) bad.push(`${el.className || el.tagName} "${el.textContent.trim().slice(0, 30)}" ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
          }
          return bad;
        });
        assert.deepEqual(low, [], `${colorScheme} ${h}`);
      }
      last = p;
    }
    return last;
  },
  async 'the signed-in person is the payer; totals are shared'(open) {
    const p = await open(1440, { who: 'keerthi' });
    assert.match(await p.locator('.viewer').innerText(), /Signed in as Keerthi/);
    assert.equal(await p.getByText('Preview as').count(), 0);
    assert.equal(await p.locator('.quick select').inputValue(), 'keerthi');
    assert.equal(await big(p), '₹26,234.50');
    await p.locator('.quick .amount input').fill('100');
    await p.keyboard.press('Enter');
    assert.match(await p.locator('.paid').innerText(), /Keerthi paid ₹22,305.50/);
    return p;
  },
  async 'two people: each sees the other’s changes without reloading'(open, house) {
    const [a, b] = await Promise.all([open(375), open(1440, { who: 'keerthi' })]);
    await add(a, '250', 'Bus tickets');
    await row(b, 'Bus tickets').waitFor({ timeout: 8000 });
    assert.equal(await tin(b, 'family'), '₹12,024.50 left');
    await b.goto(b.site + '#/plan');
    await b.locator('#s-keerthi').fill('65000');
    await b.getByRole('button', { name: 'Save plan' }).click();
    await a.locator('[data-tin=family] .tin-left', { hasText: '₹16,024.50' }).waitFor({ timeout: 8000 }); // + 4,000
    await b.goto(b.site + '#/expenses');
    await row(b, 'Bus tickets').locator('.row-main').click();
    assert.match(await b.locator('.sheet .help').innerText(), /Last changed by Jinesh, today at/);
    await b.locator('.sheet .danger').click();
    await row(a, 'Bus tickets').waitFor({ state: 'detached', timeout: 8000 });
    assert.equal(await tin(a, 'family'), '₹16,274.50 left');
    assert.deepEqual(a.problems, []);
    return b;
  },
  async 'conflict: both edit the same expense, and the person decides'(open) {
    const opts = { networkErrors: true };
    const [a, b] = await Promise.all([open(375, opts), open(375, { who: 'keerthi', ...opts })]);
    // Both open the form on the same version; it stays open while the other saves.
    await edit(b, 'Milk and bread', '700', { save: false });
    await edit(a, 'Milk and bread', '500');
    await saved(a);
    await b.waitForTimeout(5000); // long enough for the page behind the form to have refreshed
    await b.locator('.sheet .primary').click();
    await b.locator('.ask').waitFor();
    assert.match(await b.locator('.ask').innerText(), /Saved now: ₹500.*\(Jinesh, today at[\s\S]*Yours, not saved: ₹700/);
    assert.match(await status(b).innerText(), /1 change not saved/);
    assert.equal(await b.locator('.swipe-toast__title').count(), 0);
    await b.getByRole('button', { name: 'Show it' }).click();
    assert.ok(await b.locator('.ask').evaluate(e => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight));
    await row(b, '₹500').waitFor(); // the page shows what is really saved
    await b.reload();
    await b.locator('.ask').waitFor(); // still there after a reload
    await b.getByRole('button', { name: 'Use mine' }).click();
    await saved(b);
    await row(a, '₹700').waitFor({ timeout: 8000 });
    // The other choice, against a deletion.
    await edit(a, 'Milk and bread', '800', { save: false });
    await row(b, 'Milk and bread').locator('.row-main').click();
    await b.locator('.sheet .danger').click();
    await saved(b);
    await a.locator('.sheet .primary').click();
    await a.locator('.ask', { hasText: 'deleted (Keerthi' }).waitFor();
    await a.getByRole('button', { name: 'Keep what is saved' }).click();
    await saved(a);
    assert.equal(await row(a, 'Milk and bread').count(), 0);
    assert.equal(await tin(a, 'family'), '₹12,694.50 left'); // 12,274.50 + 420
    assert.deepEqual(a.problems, []);
    return b;
  },
  async 'conflict: a plan being edited is never overwritten silently'(open) {
    const opts = { networkErrors: true };
    const [a, b] = await Promise.all([open(1440, opts), open(1440, { who: 'keerthi', ...opts })]);
    // The first save this month makes a December plan; both start from the same one.
    await plan(a);
    await plan(b);
    await b.locator('#g-months').fill('9');
    await a.locator('#s-jinesh').fill('70000');
    await a.getByRole('button', { name: 'Save plan' }).click();
    await saved(a);
    await b.waitForTimeout(5000);
    assert.equal(await b.locator('#g-months').inputValue(), '9'); // typing is not disturbed
    await b.getByRole('button', { name: 'Save plan' }).click();
    await b.locator('.ask', { hasText: 'The saving plan for December 2026 was changed in two places' }).waitFor();
    assert.match(await b.locator('.ask').innerText(), /₹70,000 and ₹55,000[\s\S]*₹60,000 and ₹55,000/);
    await b.getByRole('button', { name: 'Keep what is saved' }).click();
    await saved(b);
    assert.equal(await b.locator('#s-jinesh').inputValue(), '70000');
    return b;
  },
  async 'offline: add, edit, delete, close the page, come back'(open, house) {
    const p = await open(375, { networkErrors: true });
    const other = await open(1440, { who: 'keerthi' });
    const ctx = p.context();
    await ctx.setOffline(true);
    await add(p, '100', 'Offline tea');
    await add(p, '200', 'Offline auto');
    await isStatus(p, '2 changes not saved yet, kept on this device');
    assert.match(await row(p, 'Offline tea').innerText(), /Not saved yet\. Family/);
    await edit(p, 'Offline tea', '150');
    await edit(p, 'Milk and bread', '400');
    await row(p, 'Offline auto').locator('.row-main').click();
    await p.locator('.sheet .danger').click();
    await isStatus(p, '5 changes not saved yet');
    assert.equal(await tin(p, 'family'), '₹12,144.50 left'); // 12,274.50 − 150 + 20
    assert.equal(await row(other, 'Offline tea').count(), 0);
    // The page is closed while offline. A new one in the same browser sends what was left.
    await p.close();
    await ctx.setOffline(false);
    const q = await ctx.newPage();
    q.problems = [];
    q.site = p.site;
    await q.clock.install({ time: NOW });
    await q.goto(p.site);
    await saved(q);
    assert.equal(await tin(q, 'family'), '₹12,144.50 left');
    // The five changes arrive one by one, so wait for the last.
    await other.locator('[data-tin=family] .tin-left', { hasText: '₹12,144.50' }).waitFor({ timeout: 8000 });
    assert.equal(await row(other, 'Offline tea').count(), 1);
    assert.equal(await row(other, 'Offline auto').count(), 0);
    const { body } = await house.api('/api/state');
    assert.equal(body.state.expenses.length, 41); // 40 + tea; the auto was added and deleted
    assert.equal(body.state.expenses.filter(e => e.note === 'Offline tea').length, 1);
    return other;
  },
  async 'a lost answer does not add it twice'(open, house) {
    const p = await open(375, { networkErrors: true });
    house.mode = 'lose-answers';
    await add(p, '100', 'Only once');
    await isStatus(p, '1 change not saved yet');
    await p.waitForTimeout(3000); // tries again, and loses the answer again
    assert.equal(await tin(p, 'family'), '₹12,174.50 left');
    house.mode = 'ok';
    await saved(p);
    assert.equal(await tin(p, 'family'), '₹12,174.50 left');
    const { body } = await house.api('/api/state');
    assert.equal(body.state.expenses.filter(e => e.note === 'Only once').length, 1);
    return p;
  },
  async 'the server is down, then back'(open, house) {
    const p = await open(375, { networkErrors: true });
    house.mode = 'down';
    await add(p, '100', 'Wait for me');
    await isStatus(p, 'No connection. 1 change not saved yet');
    const fresh = await open(375, { networkErrors: true, loads: false });
    await fresh.getByRole('heading', { name: 'No connection' }).waitFor();
    await fresh.getByRole('button', { name: 'Try now' }).click();
    await fresh.getByRole('heading', { name: 'No connection' }).waitFor();
    house.mode = 'ok'; // both pages recover by themselves
    await p.locator('.save-state', { hasText: 'All changes saved.' }).waitFor({ timeout: 20000 });
    await row(fresh, 'Wait for me').waitFor({ timeout: 20000 });
    return p;
  },
  async 'sign-in runs out: said clearly, and nothing is lost'(open, house) {
    const p = await open(375, { networkErrors: true });
    house.mode = 'expired';
    await add(p, '100', 'Late one');
    await p.locator('.alert', { hasText: 'You are signed out' }).waitFor();
    assert.match(await p.locator('.alert').innerText(), /stay on this device/);
    house.mode = 'ok';
    await p.getByRole('link', { name: 'Sign in again' }).click();
    await saved(p);
    await row(p, 'Late one').waitFor();
    return p;
  },
  async 'one person’s waiting changes never go in as the other'(open, house) {
    const p = await open(375, { networkErrors: true });
    house.mode = 'down';
    await add(p, '100', 'Mine');
    await isStatus(p, '1 change not saved yet');
    await p.context().addCookies([{ name: 'who', value: 'keerthi', url: p.site }]);
    house.mode = 'ok';
    await p.locator('.alert', { hasText: 'You are signed out' }).waitFor({ timeout: 20000 });
    await p.reload();
    await saved(p);
    assert.equal((await house.api('/api/state')).body.state.expenses.length, 40);
    await p.context().addCookies([{ name: 'who', value: 'jinesh', url: p.site }]);
    await p.reload();
    await row(p, 'Mine').waitFor();
    await saved(p);
    const { body } = await house.api('/api/state');
    const mine = body.state.expenses.find(e => e.note === 'Mine');
    assert.equal(body.marks[`expense:${mine.id}`].by, 'jinesh');
    return p;
  },
  async 'sign-in screens: nobody, a third person'(open) {
    const [none, third] = await Promise.all([
      open(375, { who: null, loads: false, networkErrors: true }), open(1440, { who: 'three@example.test', loads: false, networkErrors: true })
    ]);
    await none.getByRole('heading', { name: 'Please sign in' }).waitFor();
    await third.getByRole('heading', { name: 'This email cannot open it' }).waitFor();
    for (const p of [none, third]) {
      assert.doesNotMatch(await p.locator('body').innerText(), /₹|Jinesh|Keerthi/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await third.getByRole('link').getAttribute('href'), '/cdn-cgi/access/logout');
    assert.deepEqual(none.problems, []);
    return third;
  },
  async 'export, change things, restore: identical totals for both'(open) {
    const [p, other] = await Promise.all([open(375), open(1440, { who: 'keerthi' })]);
    const totals = async page => {
      await page.goto(page.site + '#/');
      return Promise.all([big(page), ...['emergency', 'entertainment', 'family', 'other'].map(id => tin(page, id))]);
    };
    const before = await totals(p);
    await p.goto(p.site + '#/backup');
    const get = async name => (await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name, exact: true }).click()]))[0];
    const backup = await get('Full backup');
    const sheet = await get('Spreadsheet');
    assert.match(backup.suggestedFilename(), /^family-finance-backup-2026-12-31\.json$/);
    const rows = (await readFile(await sheet.path(), 'utf8')).trim().split('\r\n');
    assert.equal(rows.length, 47); // 40 and a heading; then the starting money: a gap, a heading and four funds
    assert.match(rows[1], /^2026-12-31,420\.00,"Family","Milk and bread","Keerthi"/);
    await p.goto(p.site + '#/');
    await add(p, '5000', 'Mistake');
    await plan(p);
    await p.locator('#s-jinesh').fill('0');
    await p.locator('#s-keerthi').fill('90000');
    await p.getByRole('button', { name: 'Save plan' }).click();
    await saved(p);
    assert.notDeepEqual(await totals(p), before);
    await p.goto(p.site + '#/backup');
    await p.locator('#b-file').setInputFiles({ name: 'photo.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await p.locator('.alert', { hasText: 'not a backup' }).waitFor();
    await p.locator('#b-file').setInputFiles(await backup.path());
    const compare = await p.locator('.compare').innerText();
    assert.match(compare, /Expenses\s+41\s+40/);
    assert.match(compare, /Left to spend\s+\S+\s+₹26,234\.50/);
    await p.getByRole('button', { name: 'Replace with this backup' }).click();
    await p.getByRole('button', { name: 'Cancel' }).click();
    assert.notDeepEqual(await totals(p), before); // cancelled: nothing replaced
    await p.goto(p.site + '#/backup');
    await p.locator('#b-file').setInputFiles(await backup.path());
    await p.getByRole('button', { name: 'Replace with this backup' }).click();
    await p.getByRole('button', { name: 'Replace everything' }).click();
    await p.locator('.swipe-toast__title', { hasText: 'The backup is back in place' }).waitFor();
    await saved(p);
    await p.goto(p.site + '#/expenses');
    await row(p, 'Mistake').waitFor({ state: 'detached' });
    assert.deepEqual(await totals(p), before);
    await row(other, 'Mistake').waitFor({ state: 'detached', timeout: 8000 });
    assert.deepEqual(await totals(other), before);
    assert.deepEqual(other.problems, []);
    return p;
  },
  async 'salary and split change every total'(open, house) {
    const p = await open(1440);
    await plan(p);
    await p.locator('#s-jinesh').fill('70000');
    assert.equal(await share(p, 'To share'), '₹90,000');
    assert.equal(await share(p, 'Family'), '₹36,000');
    await p.locator('#v-family').fill('50');
    assert.match(await p.locator('.save .error').innerText(), /adds up to 110%. Take off 10%/);
    assert.equal(await p.locator('.plan .primary').isDisabled(), true);
    await p.locator('#v-other').fill('10');
    await p.getByRole('button', { name: 'Save plan' }).click();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'emergency'), '₹1,31,500 saved'); // 128,500 + 3,000
    assert.equal(await tin(p, 'family'), '₹25,274.50 left'); // 12,274.50 + 13,000
    assert.equal(await tin(p, 'other'), '₹8,110 left'); // 15,110 − 7,000
    assert.equal(await tin(p, 'entertainment'), 'Over by ₹150'); // −1,150 + 1,000
    assert.equal(await big(p), '₹33,234.50');
    await p.getByRole('button', { name: 'Earlier month' }).click();
    assert.equal(await tin(p, 'family'), '₹3,750 left'); // November unchanged
    return p;
  },
  async 'starting money: preview, save, undo, reload, above the target'(open) {
    const p = await open(375);
    await plan(p);
    assert.match(await p.locator('[aria-labelledby=p-start]').innerText(), /At the start of October 2026: Emergency ₹60,000\./);
    await p.getByRole('link', { name: 'Change starting money' }).click();
    await p.locator('.start').waitFor();
    const cells = () => p.locator('.start .compare tbody td:last-child').allInnerTexts();
    assert.deepEqual(await cells(), ['₹1,28,500', '−₹1,150', '₹12,274.50', '₹15,110', '₹26,234.50']);
    assert.equal(await p.locator('.save').count(), 0);
    await p.locator('#st-emergency').fill('75,000');
    await p.locator('#st-entertainment').fill('-500'); // a typed minus ticks Overspent
    assert.ok(await p.getByRole('checkbox', { name: 'Entertainment was overspent' }).isChecked());
    await p.locator('#st-family').fill('2000');
    // +15,000, −500, +2,000; and 3,30,000 − 1,43,500 = 1,86,500, ÷ 24,000 = 7.8, so 8 months
    assert.deepEqual(await cells(), ['₹1,43,500', '−₹1,650', '₹14,274.50', '₹15,110', '₹27,734.50']);
    assert.match(await p.locator('.start .goal').last().innerText(), /August 2027, 8 months/);
    await p.locator('#st-other').fill('12x');
    assert.ok(await p.getByRole('button', { name: 'Save', exact: true }).isDisabled());
    await p.locator('#st-other').fill('');
    await p.locator('.nav a', { hasText: 'Home' }).click(); // a look elsewhere keeps what is typed
    assert.equal(await tin(p, 'emergency'), '₹1,28,500 saved');
    await p.goto(p.site + '#/start');
    assert.equal(await p.locator('#st-family').inputValue(), '2000');
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal(await toast(p), 'Starting money is ₹76,500');
    assert.match(await p.locator('[aria-labelledby=p-start]').innerText(), /Emergency ₹75,000, Entertainment −₹500, Family ₹2,000/);
    await p.locator('.nav a', { hasText: 'Home' }).click();
    assert.equal(await tin(p, 'emergency'), '₹1,43,500 saved');
    assert.equal(await big(p), '₹27,734.50');
    await p.getByRole('button', { name: 'Undo' }).click();
    assert.equal(await big(p), '₹26,234.50');
    await p.goto(p.site + '#/start');
    await p.locator('#st-emergency').fill('500000');
    assert.match(await p.locator('.start .goal').last().innerText(), /has reached its target of ₹3,30,000/);
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    await p.locator('[aria-labelledby=p-start]').waitFor();
    assert.equal(await p.locator('.alert, .ask').count(), 0);
    if (!PAGES) await saved(p);
    await p.reload();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'emergency'), '₹5,68,500 saved');
    assert.match(await p.locator('[data-tin=emergency] .tin-sub').innerText(), /^100% of ₹3,30,000/);
    return p;
  },
  async 'starting money: the first month moves only when nothing is lost'(open) {
    const p = await open(1440);
    await p.goto(p.site + '#/start');
    const pick = m => p.locator('#st-from').selectOption(m);
    const button = p.getByRole('button', { name: 'Save', exact: true });
    const cells = () => p.locator('.start .compare tbody td:last-child').allInnerTexts();
    await pick('2026-11');
    assert.match(await p.locator('#st-note').innerText(), /12 expenses are from before November 2026 and would stop counting\. Pick October 2026 or earlier/);
    assert.ok(await button.isDisabled());
    await pick('2026-08');
    assert.match(await p.locator('#st-note').innerText(), /shares of August 2026 to September 2026 are added/);
    // Two more months of 24,000 / 8,000 / 32,000 / 16,000
    assert.deepEqual(await cells(), ['₹1,76,500', '₹14,850', '₹76,274.50', '₹47,110', '₹1,38,234.50']);
    await button.click();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'family'), '₹76,274.50 left');
    for (let i = 0; i < 4; i++) await p.getByRole('button', { name: 'Earlier month' }).click();
    assert.match(await p.locator('.month').innerText(), /August 2026/);
    assert.ok(await p.getByRole('button', { name: 'Earlier month' }).isDisabled());
    await p.goto(p.site + '#/start');
    await pick('2026-10');
    assert.match(await p.locator('#st-note').innerText(), /shares of August 2026 to September 2026 stop counting/);
    await button.click();
    await p.goto(p.site + '#/');
    assert.equal(await big(p), '₹26,234.50');
    return p;
  },
  async 'starting money: a new household is asked first, both see the answer'(open, house) {
    await house.fill(EMPTY('2026-12'));
    const [a, b] = await Promise.all([open(375), open(1440, { who: 'keerthi' })]);
    for (const p of [a, b]) await p.locator('.ask', { hasText: 'Do you already have money set aside?' }).waitFor();
    await a.getByRole('button', { name: 'Start from zero' }).click();
    assert.equal(await a.locator('.ask').count(), 0);
    await b.locator('.ask').waitFor({ state: 'detached', timeout: 8000 });
    await a.getByRole('button', { name: 'Undo' }).click();
    await b.locator('.ask').waitFor({ timeout: 8000 });
    await b.getByRole('link', { name: 'Enter starting money' }).click();
    assert.ok(await b.getByRole('button', { name: 'Start from zero' }).isEnabled());
    await b.locator('#st-emergency').fill('132000');
    await b.getByRole('button', { name: 'Save', exact: true }).click();
    await b.locator('.plan-in').waitFor();
    await a.locator('.ask').waitFor({ state: 'detached', timeout: 8000 });
    assert.equal(await tin(a, 'emergency'), '₹1,32,000 saved');
    await a.goto(a.site + '#/start');
    assert.match(await a.locator('.start').innerText(), /Last changed by Keerthi, today at/);
    assert.deepEqual(a.problems, []);
    return b;
  },
  async 'starting money: a clash asks, offline waits'(open) {
    const opts = { networkErrors: true };
    const [a, b] = await Promise.all([open(375, opts), open(375, { who: 'keerthi', ...opts })]);
    await Promise.all([a, b].map(p => p.goto(p.site + '#/start')));
    await b.locator('#st-other').fill('700');
    await a.locator('#st-other').fill('500');
    await a.getByRole('button', { name: 'Save', exact: true }).click();
    await saved(a);
    await b.waitForTimeout(5000);
    assert.equal(await b.locator('#st-other').inputValue(), '700');
    await b.getByRole('button', { name: 'Save', exact: true }).click();
    await b.locator('.ask', { hasText: 'The starting money was changed in two places' }).waitFor();
    assert.match(await b.locator('.ask').innerText(), /Saved now: from October 2026: .*Other expenses ₹500 \(Jinesh[\s\S]*Yours, not saved: .*Other expenses ₹700/);
    await b.getByRole('button', { name: 'Use mine' }).click();
    await saved(b);
    await a.context().setOffline(true);
    await a.goto(a.site + '#/start');
    await a.locator('#st-emergency').fill('61000');
    await a.getByRole('button', { name: 'Save', exact: true }).click();
    await isStatus(a, '1 change not saved yet, kept on this device');
    await a.goto(a.site + '#/');
    assert.equal(await tin(a, 'emergency'), '₹1,29,500 saved');
    await a.context().setOffline(false);
    await a.evaluate(() => dispatchEvent(new Event('online')));
    // It was made on figures a had seen or not; either way nothing is lost silently.
    await a.locator('.save-state', { hasText: /All changes saved|Your answer/ }).waitFor({ timeout: 20000 });
    if (await a.locator('.ask').count()) await a.getByRole('button', { name: 'Use mine' }).click();
    await saved(a);
    await b.goto(b.site + '#/');
    await b.locator('[data-tin=emergency] .tin-left', { hasText: '₹1,29,500' }).waitFor({ timeout: 8000 });
    return b;
  },
  async 'starting money: an offline expense from before a later start is not lost'(open, house) {
    await house.fill({ ...EMPTY('2026-10'), startSet: true });
    const [a, b] = await Promise.all([open(375, { networkErrors: true }), open(1440, { who: 'keerthi' })]);
    await a.context().setOffline(true);
    await a.locator('.nav-add').click();
    await a.locator('.sheet .amount input').fill('300');
    await a.locator('.sheet input[type=date]').fill('2026-10-05');
    await a.locator('.sheet .primary').click();
    await isStatus(a, '1 change not saved yet');
    await b.goto(b.site + '#/start');
    await b.locator('#st-from').selectOption('2026-12');
    await b.getByRole('button', { name: 'Save', exact: true }).click();
    await saved(b);
    await a.context().setOffline(false);
    await a.locator('.ask', { hasText: 'An expense was not saved' }).waitFor({ timeout: 20000 });
    assert.match(await a.locator('.ask').innerText(), /₹300 from/);
    assert.deepEqual(b.problems, []);
    return a;
  },
  async 'zero salary'(open, house) {
    const p = await open(375);
    await plan(p);
    await p.locator('#s-jinesh').fill('0');
    await p.locator('#s-keerthi').fill('');
    assert.match(await p.locator('.save .error').innerText(), /₹35,000 more than both salaries/);
    await p.getByRole('button', { name: 'Save plan' }).click();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'emergency'), '₹1,04,500 saved'); // 128,500 − 24,000
    assert.equal(await tin(p, 'family'), 'Over by ₹19,725.50'); // 3,750 − 23,475.50
    assert.equal(await tin(p, 'entertainment'), 'Over by ₹9,150'); // 300 − 9,450
    assert.equal(await tin(p, 'other'), 'Over by ₹890'); // 6,600 − 7,490
    assert.match(await p.locator('.headline-label').innerText(), /Overspent by/);
    assert.equal(await big(p), '₹29,765.50');
    return p;
  },
  async 'cover an overspent fund, and move it back'(open, house) {
    const p = await open(375);
    await p.getByRole('button', { name: 'Cover it' }).click();
    assert.equal(await p.locator('#cover-amount').inputValue(), '1150');
    await p.locator('#cover-amount').fill('99999');
    assert.equal(await p.locator('.sheet .primary').isDisabled(), true);
    await p.locator('#cover-amount').fill('1150');
    await p.locator('.sheet .primary').click();
    assert.equal(await tin(p, 'entertainment'), '₹0 left');
    assert.equal(await tin(p, 'other'), '₹13,960 left');
    assert.equal(await big(p), '₹26,234.50');
    // It starts below the first screen, so scroll to it as a person would.
    await p.getByRole('button', { name: 'Move back' }).evaluate(e => e.scrollIntoView({ block: 'center' }));
    await p.getByRole('button', { name: 'Move back' }).click();
    assert.equal(await tin(p, 'other'), '₹15,110 left');
    return p;
  },
  async 'rupee amounts, too much, scale to fit'(open, house) {
    const p = await open(1440);
    await plan(p);
    await p.getByRole('radio', { name: 'Rupees' }).click();
    assert.equal(await p.locator('#v-family').inputValue(), '32000');
    await p.locator('#s-keerthi').fill('15000'); // 40,000 to share, 80,000 typed
    assert.match(await p.locator('.save .error').innerText(), /need ₹40,000 more/);
    await p.getByRole('button', { name: 'Scale to fit' }).click();
    assert.equal(await p.locator('#v-family').inputValue(), '16000');
    await p.locator('#s-keerthi').fill('abc');
    assert.match(await p.locator('.save .error').innerText(), /cannot be read/);
    return p;
  },
  async 'keyboard only: add an expense, close a sheet'(open, house) {
    const p = await open(375);
    for (let i = 0; i < 20 && !(await p.evaluate(() => document.activeElement?.matches('.nav-add'))); i++) await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await p.locator('.sheet').waitFor();
    await p.keyboard.press('Enter');
    assert.match(await p.locator('.sheet .error').innerText(), /Enter an amount/);
    await p.keyboard.type('80');
    await p.keyboard.press('Enter');
    assert.equal(await toast(p), 'Added ₹80 to Other expenses');
    await p.locator('.nav-add').focus();
    await p.keyboard.press('Enter');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.sheet').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.className), 'nav-add');
    return p;
  },
  async 'no sideways scroll at 320, 375, 768 and 1440'(open, house) {
    let last;
    await Promise.all([320, 375, 768, 1440].map(async w => {
      const p = await open(w);
      for (const h of ['#/', '#/expenses', '#/plan', '#/start', '#/backup']) {
        await p.goto(p.site + h);
        await p.waitForTimeout(150);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w} ${h} scrolls sideways`);
      }
      assert.deepEqual(p.problems, []);
      await p.goto(p.site + '#/');
      // Names and amounts in a tin must not touch, even on the narrowest phone.
      const touching = await p.evaluate(() =>
        [...document.querySelectorAll('.tin-text')].filter(t => {
          const box = q => {
            const range = document.createRange();
            range.selectNodeContents(t.querySelector(q));
            return range.getBoundingClientRect();
          };
          const [a, b] = [box('.tin-name'), box('.tin-left')];
          return a.right > b.left && a.bottom > b.top + 2 && b.bottom > a.top + 2;
        }).length
      );
      assert.equal(touching, 0, `${w}: a fund name touches its amount`);
      last = p;
    }));
    return last;
  },
  async 'keyboard: focus is never behind the floating bar'(open, house) {
    const p = await open(375);
    for (const h of ['#/', '#/expenses', '#/plan', '#/start', '#/backup']) {
      await p.goto(p.site + h);
      const hidden = [];
      for (let i = 0; i < 40; i++) {
        await p.keyboard.press('Tab');
        const name = await p.evaluate(() => {
          const e = document.activeElement;
          if (e === document.body || e.closest('.nav')) return '';
          const [r, n] = [e.getBoundingClientRect(), document.querySelector('.nav').getBoundingClientRect()];
          return r.bottom > n.top && r.top < n.bottom ? `${e.className || e.tagName} ${e.textContent.slice(0, 20)}` : '';
        });
        if (name) hidden.push(name);
      }
      assert.deepEqual(hidden, [], h);
    }
    return p;
  },
  async 'theme: follows the device, switches, is remembered'(open, house) {
    const p = await open(375, { colorScheme: 'dark' });
    const page = () => p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    assert.equal(await page(), 'rgb(15, 22, 36)');
    await p.getByRole('button', { name: 'Use light theme' }).click();
    assert.equal(await page(), 'rgb(243, 245, 248)');
    await p.reload();
    assert.equal(await page(), 'rgb(243, 245, 248)');
    return p;
  },
  async 'motion on: fills land right and typing is never blocked'(open, house) {
    const p = await open(1440, { reducedMotion: 'no-preference' });
    await p.locator('.quick .amount input').fill('5');
    assert.equal(await p.locator('.quick .primary').innerText(), 'Add ₹5 to Other expenses');
    await p.waitForTimeout(1500);
    const y = await p.locator('[data-tin=family] .fill').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).m41 / e.offsetWidth);
    assert.ok(Math.abs(y - (12274.5 / 35750 - 1)) < 0.01, `fill ${y}`);
    assert.equal(await p.locator('[data-tin=family]').evaluate(e => getComputedStyle(e).transform), 'none');
    return p;
  }
};
// ONLY='cover' runs the flows whose name contains it.
const SHARED = [
  'phone: add, undo, edit, delete, reload', 'phone: swipe a row, then tap Delete', 'filters add up', 'text is readable in both themes',
  'starting money: preview, save, undo, reload, above the target', 'starting money: the first month moves only when nothing is lost',
  'salary and split change every total', 'zero salary', 'cover an overspent fund, and move it back', 'rupee amounts, too much, scale to fit',
  'keyboard only: add an expense, close a sheet', 'no sideways scroll at 320, 375, 768 and 1440', 'keyboard: focus is never behind the floating bar',
  'theme: follows the device, switches, is remembered', 'motion on: fills land right and typing is never blocked'
];
const chosen = PAGES ? { ...Object.fromEntries(SHARED.map(name => [name, flows[name]])), ...pagesFlows({ tin, big, toast, plan, add, row }) } : flows;
const queue = Object.entries(chosen).filter(([name]) => name.includes(process.env.ONLY ?? ''));
const worker = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) await check(...next);
};
async function check(name, run) {
  let house;
  try {
    house = PAGES ? await servePages() : await startHousehold();
    if (!PAGES) await house.fill(sample);
    const open = opener(house);
    const p = await run(open, house);
    assert.deepEqual(p.problems, []);
    console.log('ok   ', name);
  } catch (e) {
    failed++;
    console.log('FAIL ', name, '\n      ', String(e.message).split('\n').slice(0, 9).join('\n       '));
  } finally {
    await house?.stop();
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
