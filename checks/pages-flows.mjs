// What only the static sample version has to do.
import assert from 'node:assert/strict';

export const pagesFlows = ({ tin, big, toast, plan, add, row }) => ({
  async 'pages: preview switch changes the payer, not the totals, and is remembered'(open) {
    const p = await open(1440);
    assert.equal(await p.locator('.quick select').inputValue(), 'jinesh');
    await p.getByRole('radio', { name: 'Keerthi' }).click();
    assert.equal(await p.locator('.quick select').inputValue(), 'keerthi');
    assert.equal(await big(p), '₹26,234.50');
    await p.locator('.quick .amount input').fill('100');
    await p.keyboard.press('Enter');
    assert.match(await p.locator('.paid').innerText(), /Keerthi paid ₹22,305.50/);
    await p.reload();
    assert.equal(await p.locator('.quick select').inputValue(), 'keerthi');
    assert.match(await p.locator('.paid').innerText(), /Keerthi paid ₹22,305.50/);
    return p;
  },
  async 'pages: everything survives a reload, then reset and undo'(open) {
    const p = await open(375);
    await add(p, '250', 'Kept here');
    await p.locator('[data-tin=entertainment]').getByRole('button', { name: 'Cover it' }).click();
    await p.locator('.sheet .primary').click();
    await plan(p);
    await p.locator('#s-keerthi').fill('65000');
    await p.getByRole('button', { name: 'Save plan' }).click();
    const read = async () => {
      await p.goto(p.site + '#/');
      return Promise.all([big(p), ...['emergency', 'entertainment', 'family', 'other'].map(id => tin(p, id))]);
    };
    const before = await read();
    await p.reload();
    assert.deepEqual(await read(), before);
    await row(p, 'Kept here').waitFor();
    await plan(p);
    assert.equal(await p.locator('#s-keerthi').inputValue(), '65000');
    await p.goto(p.site + '#/');
    await p.getByRole('button', { name: 'Reset sample figures' }).click();
    assert.equal(await toast(p), 'Sample figures are back');
    assert.equal(await big(p), '₹26,234.50');
    assert.equal(await row(p, 'Kept here').count(), 0);
    await p.getByRole('button', { name: 'Undo' }).click();
    assert.deepEqual(await read(), before);
    await p.getByRole('button', { name: 'Reset sample figures' }).click();
    await p.reload();
    assert.equal(await big(p), '₹26,234.50');
    return p;
  },
  async 'pages: screens open directly, reload in place, and Backup is not there'(open) {
    const p = await open(768);
    for (const [hash, heading] of [['#/plan', 'Plan'], ['#/expenses', 'Expenses'], ['#/expenses?fund=family', 'Expenses']]) {
      const q = await p.context().newPage();
      await q.goto(p.site + hash);
      for (const again of [false, true]) {
        if (again) await q.reload();
        await q.locator(`.nav a[aria-current=page]`, { hasText: heading }).waitFor();
        assert.equal(q.url(), p.site + hash);
      }
      await q.close();
    }
    await p.goto(p.site.slice(0, -1)); // without the last slash
    assert.equal(p.url(), p.site);
    await p.goto(p.site + '#/backup');
    await p.locator('.carrier').waitFor();
    assert.ok(await p.locator('.brand img').evaluate(e => e.naturalWidth > 0));
    return p;
  },
  async 'pages: two tabs do not undo each other, damaged storage starts clean'(open) {
    const p = await open(375);
    const q = await p.context().newPage();
    await q.clock.install({ time: new Date('2026-12-31T12:00:00') });
    await q.goto(p.site);
    await add(p, '100', 'First tab');
    await row(q, 'First tab').waitFor();
    await add(q, '200', 'Second tab');
    await row(p, 'Second tab').waitFor();
    assert.equal(await tin(p, 'family'), '₹11,974.50 left');
    await p.evaluate(() => localStorage.setItem('family-finance:sample-version', '{"plans":'));
    await p.reload();
    assert.equal(await big(p), '₹26,234.50');
    return p;
  },
  async 'pages: a copy kept by the earlier version still works, and gets starting money'(open) {
    const p = await open(375);
    await add(p, '250', 'From before');
    // The earlier version kept exactly these five things.
    await p.evaluate(() => {
      const key = 'family-finance:sample-version';
      const { startMonth, startBalance, plans, expenses, moves } = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ startMonth, startBalance, plans, expenses, moves }));
    });
    await p.reload();
    await row(p, 'From before').waitFor();
    assert.equal(await tin(p, 'family'), '₹12,024.50 left');
    await p.goto(p.site + '#/start');
    await p.locator('#st-family').fill('1000');
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    await p.reload();
    await p.goto(p.site + '#/');
    assert.equal(await tin(p, 'family'), '₹13,024.50 left');
    await row(p, 'From before').waitFor();
    return p;
  },
  async 'pages: an undo that would hide an expense is refused, and nothing is lost'(open) {
    const p = await open(375);
    await p.evaluate(() => {
      const key = 'family-finance:sample-version';
      const fund = n => ({ emergency: n, entertainment: n, family: n, other: n });
      localStorage.setItem(key, JSON.stringify({
        startMonth: '2026-10', startBalance: fund(0), moves: [],
        plans: [{ from: '2026-10', salaries: { jinesh: 0, keerthi: 0 }, fixedCosts: [], split: { mode: 'percent', percent: fund(2500) }, everydayEssentials: 0, targetMonths: 6 }],
        expenses: [{ id: 'a', amount: 100, fund: 'other', note: 'October', paidBy: 'jinesh', date: '2026-10-05' }, { id: 'b', amount: 200, fund: 'other', note: 'December', paidBy: 'jinesh', date: '2026-12-05' }]
      }));
    });
    await p.reload();
    await p.locator('.ask', { hasText: 'Do you already have money set aside?' }).waitFor();
    const q = await p.context().newPage();
    await q.clock.install({ time: new Date('2026-12-31T12:00:00') });
    await q.goto(p.site + '#/start');
    await p.goto(p.site + '#/expenses?month=2026-10');
    await row(p, 'October').locator('.row-main').click();
    await p.locator('.sheet .danger').click();
    await q.locator('#st-from').selectOption('2026-12');
    await q.getByRole('button', { name: 'Save', exact: true }).click();
    await q.locator('[aria-labelledby=p-start]', { hasText: 'December 2026' }).waitFor();
    await p.getByRole('button', { name: 'Undo' }).click();
    assert.match(await toast(p), /^Not done\. Date is outside this record/);
    await p.reload();
    await p.goto(p.site + '#/expenses');
    await row(p, 'December').waitFor();
    return p;
  },
  async 'pages: storage blocked is said, and the page still works'(open) {
    const p = await open(375);
    await p.context().addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new Error('blocked');
      };
    });
    await p.reload();
    await add(p, '100', 'One');
    await add(p, '100', 'Two');
    assert.equal(await tin(p, 'family'), '₹12,074.50 left');
    assert.match(await p.locator('.alert').innerText(), /not keeping what you add/);
    return p;
  },
  async 'pages: the note stays in view, no server words, no outside requests'(open, house) {
    const p = await open(375);
    const hosts = new Set();
    p.context().on('request', r => hosts.add(new URL(r.url()).host));
    await p.reload();
    for (const scheme of ['light', 'dark'])
      for (const width of [320, 375, 768, 1440]) {
        await p.emulateMedia({ colorScheme: scheme });
        await p.setViewportSize({ width, height: 812 });
        for (const hash of ['#/', '#/expenses', '#/plan', '#/start']) {
          await p.goto(p.site + hash);
          await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          const seen = await p.locator('.sample-note').evaluate(e => {
            const r = e.getBoundingClientRect();
            const top = document.elementFromPoint(innerWidth / 2, r.top + r.height / 2);
            const allowed = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--note-h'));
            return { top: r.top, inFront: top === e, fits: innerWidth < 375 || r.height <= allowed + 1, wide: document.documentElement.scrollWidth > innerWidth };
          });
          assert.deepEqual(seen, { top: 0, inFront: true, fits: true, wide: false }, `${scheme} ${width} ${hash}`);
          const words = await p.locator('body').innerText();
          assert.match(words, /stays in this browser and is not shared. Do not enter real salaries/);
          assert.doesNotMatch(words, /sign(ed)? (in|out)|server|sync|all changes saved|connection|backup/i);
        }
      }
    await add(p, '100', 'Anything');
    assert.deepEqual([...hosts], [new URL(p.site).host]);
    assert.ok(house.seen.every(path => path.startsWith('/family-finance') && !path.includes('api')), house.seen.join());
    assert.match(await p.locator('meta[name=robots]').getAttribute('content'), /noindex/);
    return p;
  }
});
