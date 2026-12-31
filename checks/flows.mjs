// Run against a built copy: npm run check
// Clicks through the real page and compares every total with sums done by hand. Four flows run at a time.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const URL = process.env.SITE ?? 'http://127.0.0.1:5235/';
const NOW = new Date('2026-12-31T12:00:00');
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;

async function open(size, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: size, height: size < 800 ? 812 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Asia/Kolkata', ...opts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: NOW });
  page.problems = [];
  page.on('console', m => ['error', 'warning'].includes(m.type()) && page.problems.push(m.text()));
  page.on('pageerror', e => page.problems.push(String(e)));
  await page.goto(URL);
  return page;
}
const tin = (page, id) => page.locator(`[data-tin=${id}] .tin-left`).innerText();
const big = page => page.locator('.big .counter__sr').innerText();
const toast = page => page.locator('.swipe-toast__title').innerText();
const plan = async page => { await page.goto(URL + '#/plan'); await page.locator('.plan').waitFor(); };
const share = (page, name) => page.locator('.plan-out dl > div', { hasText: name }).locator('dd').innerText();

const flows = {
  async 'phone: add, undo, edit, delete, reload'() {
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
    await p.goto(URL + '#/expenses');
    await p.locator('.row-main', { hasText: 'Milk and bread' }).click();
    assert.equal(await p.locator('.sheet .amount input').inputValue(), '420');
    await p.locator('.sheet .amount input').fill('1,420');
    await p.locator('.sheet .fund-pick .other').click();
    await p.getByRole('button', { name: 'Save changes' }).click();
    assert.match(await p.locator('.page-head').innerText(), /₹41,415.50 in 14 expenses/);
    await p.reload();
    await p.goto(URL + '#/');
    assert.equal(await tin(p, 'family'), '₹12,694.50 left'); // +420
    assert.equal(await tin(p, 'other'), '₹13,690 left'); // 15,110 − 1,420
    await p.goto(URL + '#/expenses');
    await p.locator('.row-main', { hasText: 'Milk and bread' }).click();
    await p.locator('.sheet .danger').click();
    assert.match(await p.locator('.page-head').innerText(), /₹39,995.50 in 13 expenses/);
    return p;
  },
  async 'phone: swipe a row, then tap Delete'() {
    const p = await open(375, { hasTouch: true });
    await p.goto(URL + '#/expenses');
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
  async 'filters add up'() {
    const p = await open(768);
    await p.goto(URL + '#/expenses?fund=entertainment&month=2026-12');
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
  async 'text is readable in both themes'() {
    let last;
    for (const colorScheme of ['light', 'dark']) {
      const p = await open(375, { colorScheme });
      for (const h of ['#/', '#/expenses', '#/plan']) {
        await p.goto(URL + h);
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
  async 'person switch changes the payer, not the totals'() {
    const p = await open(1440);
    await p.getByRole('radio', { name: 'Keerthi' }).click();
    assert.equal(await p.locator('.quick select').inputValue(), 'keerthi');
    assert.equal(await big(p), '₹26,234.50');
    await p.locator('.quick .amount input').fill('100');
    await p.keyboard.press('Enter');
    assert.match(await p.locator('.paid').innerText(), /Keerthi paid ₹22,305.50/);
    return p;
  },
  async 'salary and split change every total'() {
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
    await p.goto(URL + '#/');
    assert.equal(await tin(p, 'emergency'), '₹1,31,500 saved'); // 128,500 + 3,000
    assert.equal(await tin(p, 'family'), '₹25,274.50 left'); // 12,274.50 + 13,000
    assert.equal(await tin(p, 'other'), '₹8,110 left'); // 15,110 − 7,000
    assert.equal(await tin(p, 'entertainment'), 'Over by ₹150'); // −1,150 + 1,000
    assert.equal(await big(p), '₹33,234.50');
    await p.getByRole('button', { name: 'Earlier month' }).click();
    assert.equal(await tin(p, 'family'), '₹3,750 left'); // November unchanged
    return p;
  },
  async 'zero salary'() {
    const p = await open(375);
    await plan(p);
    await p.locator('#s-jinesh').fill('0');
    await p.locator('#s-keerthi').fill('');
    assert.match(await p.locator('.save .error').innerText(), /₹35,000 more than both salaries/);
    await p.getByRole('button', { name: 'Save plan' }).click();
    await p.goto(URL + '#/');
    assert.equal(await tin(p, 'emergency'), '₹1,04,500 saved'); // 128,500 − 24,000
    assert.equal(await tin(p, 'family'), 'Over by ₹19,725.50'); // 3,750 − 23,475.50
    assert.equal(await tin(p, 'entertainment'), 'Over by ₹9,150'); // 300 − 9,450
    assert.equal(await tin(p, 'other'), 'Over by ₹890'); // 6,600 − 7,490
    assert.match(await p.locator('.headline-label').innerText(), /Overspent by/);
    assert.equal(await big(p), '₹29,765.50');
    return p;
  },
  async 'cover an overspent fund, and move it back'() {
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
  async 'rupee amounts, too much, scale to fit'() {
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
  async 'keyboard only: add an expense, close a sheet'() {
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
  async 'no sideways scroll at 320, 375, 768 and 1440'() {
    let last;
    await Promise.all([320, 375, 768, 1440].map(async w => {
      const p = await open(w);
      for (const h of ['#/', '#/expenses', '#/plan']) {
        await p.goto(URL + h);
        await p.waitForTimeout(150);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w} ${h} scrolls sideways`);
      }
      assert.deepEqual(p.problems, []);
      await p.goto(URL + '#/');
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
  async 'keyboard: focus is never behind the floating bar'() {
    const p = await open(375);
    for (const h of ['#/', '#/expenses', '#/plan']) {
      await p.goto(URL + h);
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
  async 'theme: follows the device, switches, is remembered'() {
    const p = await open(375, { colorScheme: 'dark' });
    const page = () => p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    assert.equal(await page(), 'rgb(15, 22, 36)');
    await p.getByRole('button', { name: 'Use light theme' }).click();
    assert.equal(await page(), 'rgb(243, 245, 248)');
    await p.reload();
    assert.equal(await page(), 'rgb(243, 245, 248)');
    return p;
  },
  async 'motion on: fills land right and typing is never blocked'() {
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
const queue = Object.entries(flows).filter(([name]) => name.includes(process.env.ONLY ?? ''));
const worker = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) await check(...next);
};
async function check(name, run) {
  try {
    const p = await run();
    assert.deepEqual(p.problems, []);
    console.log('ok   ', name);
  } catch (e) {
    failed++;
    console.log('FAIL ', name, '\n      ', String(e.message).split('\n').slice(0, 9).join('\n       '));
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
