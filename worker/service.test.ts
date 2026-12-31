import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { generateKeyPair } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, shared with the click-through checks
import { AUD, EMAILS, startHousehold, TEAM, token } from '../checks/household.mjs';
import type { ChangeReply, Op } from '../src/lib/api';
import { addMonths } from '../src/lib/dates';
import { fundMonth } from '../src/lib/ledger';
import { readBackup, toBackup, toSpreadsheet } from '../src/lib/export';
import { sampleState } from '../src/data/sample';
import type { Expense } from '../src/lib/types';

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const sample = sampleState(today);
let house: any;
beforeAll(async () => {
  house = await startHousehold();
  await house.fill(sample);
});
afterAll(() => house.stop());

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: crypto.randomUUID(), amount: 25075, fund: 'family', note: 'Groceries', paidBy: 'jinesh', date: today, ...over
});
const change = (op: Op | object, base = 0, as = 'jinesh', id: string = crypto.randomUUID()) => house.api('/api/change', { as, body: { id, base, op } });
const load = async (as = 'jinesh') => (await house.api('/api/state', { as })).body;

describe('who may come in', () => {
  const cases: [string, () => Promise<string | null>, number, string][] = [
    ['no token', async () => null, 401, 'signed_out'],
    ['nonsense', async () => 'abc.def.ghi', 401, 'signed_out'],
    ['expired', () => token(EMAILS.jinesh, { exp: '-1m' }), 401, 'signed_out'],
    ['another application', () => token(EMAILS.jinesh, { aud: 'someone-else' }), 401, 'signed_out'],
    ['another team', () => token(EMAILS.jinesh, { iss: 'https://evil.cloudflareaccess.com' }), 401, 'signed_out'],
    ['signed with another key', async () => token(EMAILS.jinesh, { key: (await generateKeyPair('RS256')).privateKey }), 401, 'signed_out'],
    ['an unknown key id', () => token(EMAILS.jinesh, { kid: 'k9' }), 401, 'signed_out'],
    ['a third email', () => token('three@example.test'), 403, 'not_allowed'],
    ['a token with no email', () => token(undefined), 401, 'signed_out'],
    ['a token of another type', () => token(EMAILS.jinesh, { claims: { type: 'org' } }), 403, 'not_allowed'],
    ['no signature', async () => {
      const [h, p] = (await token(EMAILS.jinesh)).split('.');
      void h;
      return `${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.`;
    }, 401, 'signed_out']
  ];
  it.each(cases)('refuses %s, for reading and for writing', async (_name, make, status, error) => {
    const jwt = await make();
    const before = (await load()).revision;
    for (const [path, body] of [
      ['/api/state', undefined],
      ['/api/change', { id: 'x', base: 0, op: { kind: 'expense.put', value: expense() } }],
      ['/api/restore', { id: 'y', revision: before, state: sample }],
      ['/api/anything', undefined]
    ] as const) {
      const r = await house.api(path, { jwt, body });
      expect([r.status, r.body.error, r.body.state]).toEqual([status, error, undefined]);
    }
    expect((await load()).revision).toBe(before);
  });
  it('lets the two people in, in any letter case, and knows who is who', async () => {
    expect((await load('jinesh')).me).toBe('jinesh');
    expect((await load('keerthi')).me).toBe('keerthi');
    expect((await house.api('/api/state', { jwt: await token(EMAILS.keerthi.toUpperCase()) })).body.me).toBe('keerthi');
  });
  it('stays closed when it is not set up properly', async () => {
    for (const vars of [
      { MEMBERS: '' }, { POLICY_AUD: '' }, { TEAM_DOMAIN: '' }, { TEAM_DOMAIN: 'https://evil.example' },
      { MEMBERS: `jinesh:${EMAILS.jinesh}` }, { MEMBERS: `jinesh:${EMAILS.jinesh},jinesh:${EMAILS.keerthi}` },
      { MEMBERS: `jinesh:${EMAILS.jinesh},keerthi:${EMAILS.jinesh}` }, { MEMBERS: `jinesh:${EMAILS.jinesh},keerthi:${EMAILS.keerthi},guest:a@b.c` }
    ]) {
      const other = await startHousehold({ vars });
      expect((await other.api('/api/state')).status, JSON.stringify(vars)).toBe(503);
      await other.stop();
    }
  });
});

describe('the test sign-in', () => {
  const built = existsSync('dist-service/index.js') ? readFileSync('dist-service/index.js', 'utf8') : '';
  it('is not in the real service or the real site', () => {
    expect(built).toContain('Cf-Access-Jwt-Assertion');
    expect(built).not.toMatch(/ff_test_user|\/dev\/|local-test|example\.test|Weekend trip/);
    expect(JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')).main).toBe('worker/index.ts');
  });
  it('is not reachable through the static sample version either', () => {
    // The two are separate builds, and the service serves only dist.
    expect(readFileSync('vite.config.ts', 'utf8')).toContain("__SAMPLE_SITE__: 'false'");
    for (const file of ['wrangler.jsonc', 'wrangler.dev.jsonc']) expect(readFileSync(file, 'utf8')).toContain('"directory": "dist"');
    const site = (dir: string) => readdirSync(`${dir}/assets`).filter(f => f.endsWith('.js')).map(f => readFileSync(`${dir}/assets/${f}`, 'utf8')).join('');
    if (existsSync('dist/assets')) {
      expect(site('dist')).toContain('/api/change');
      expect(site('dist')).not.toMatch(/Preview as|sample-version|Weekend trip/);
    }
    if (existsSync('dist-pages/assets')) {
      expect(site('dist-pages')).toContain('Preview as');
      expect(site('dist-pages')).not.toMatch(/\/api\/|Please sign in|Sign out/);
    }
  });
  it('cannot be switched on by a cookie, a header, an address or a setting', async () => {
    const other = await startHousehold({ vars: { DEV: 'true', NODE_ENV: 'development', ENVIRONMENT: 'development' } });
    for (const path of ['/api/state', '/dev/sign-in', '/dev/reset', '/api/dev/sign-in?who=jinesh']) {
      const r = await other.api(path, { jwt: null, headers: { Cookie: 'ff_test_user=jinesh; CF_Authorization=x', 'X-Person': 'jinesh', 'Cf-Access-Authenticated-User-Email': EMAILS.jinesh } });
      expect([path, r.status]).toEqual([path, 401]);
    }
    await other.stop();
  });
});

describe('writes from elsewhere', () => {
  it.each([
    ['another site', { Origin: 'https://evil.example' }], ['no origin', { Origin: null }],
    ['a cross-site request', { 'Sec-Fetch-Site': 'cross-site' }], ['a plain form', { 'Content-Type': 'text/plain' }],
    ['no site header', { 'X-Family-Finance': null }]
  ])('are refused: %s', async (_n, headers) => {
    for (const path of ['/api/change', '/api/restore'])
      expect((await house.api(path, { headers, body: { id: 'a', base: 0, op: { kind: 'expense.put', value: expense() } } })).status).toBe(403);
  });
  it('never go in under the other person’s name', async () => {
    const r = await house.api('/api/change', { as: 'keerthi', headers: { 'X-Person': 'jinesh' }, body: { id: 'a', base: 0, op: { kind: 'expense.put', value: expense() } } });
    expect([r.status, r.body.error]).toEqual([409, 'other_person']);
  });
  it('gives no other site permission to read', async () => {
    const r = await house.api('/api/state', { headers: { Origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
});

describe('input', () => {
  const plan = sample.plans[0];
  const bad: [string, object][] = [
    ['half a paisa', { kind: 'expense.put', value: expense({ amount: 10.5 }) }],
    ['zero', { kind: 'expense.put', value: expense({ amount: 0 }) }],
    ['a negative amount', { kind: 'expense.put', value: expense({ amount: -100 }) }],
    ['an amount as text', { kind: 'expense.put', value: { ...expense(), amount: '100' } }],
    ['a huge amount', { kind: 'expense.put', value: expense({ amount: 1e15 }) }],
    ['another fund', { kind: 'expense.put', value: { ...expense(), fund: 'shares' } }],
    ['another payer', { kind: 'expense.put', value: { ...expense(), paidBy: 'guest' } }],
    ['31 February', { kind: 'expense.put', value: expense({ date: `${today.slice(0, 4)}-02-31` }) }],
    ['a future date', { kind: 'expense.put', value: expense({ date: '2099-01-01' }) }],
    ['a date before the record', { kind: 'expense.put', value: expense({ date: '2001-01-01' }) }],
    ['a long note', { kind: 'expense.put', value: expense({ note: 'x'.repeat(81) }) }],
    ['a strange id', { kind: 'expense.put', value: expense({ id: "a'; DROP TABLE expenses;--" }) }],
    ['a move to the same fund', { kind: 'move.put', value: { id: 'm', amount: 100, from: 'family', to: 'family', month: today.slice(0, 7) } }],
    ['a split over 100%', { kind: 'plan.put', value: { ...plan, split: { mode: 'percent', percent: { emergency: 9000, entertainment: 9000, family: 0, other: 0 } } } }],
    ['a plan with no salaries', { kind: 'plan.put', value: { ...plan, salaries: undefined } }],
    ['an unknown change', { kind: 'meta.put', value: {} }]
  ];
  it.each(bad)('refuses %s', async (_n, op) => {
    const before = (await load()).revision;
    expect((await change(op)).status).toBe(400);
    expect((await load()).revision).toBe(before);
  });
  it('refuses unreadable and oversized bodies', async () => {
    expect((await house.api('/api/change', { body: '{nope' })).status).toBe(400);
    expect((await house.api('/api/change', { body: `{"a":"${'x'.repeat(70_000)}"}` })).status).toBe(400);
  });
  it('keeps text that looks like SQL as plain text, and drops unknown fields', async () => {
    const e = expense({ note: "Robert'); DROP TABLE expenses;--" });
    expect((await change({ kind: 'expense.put', value: { ...e, admin: true } })).status).toBe(200);
    expect((await load()).state.expenses.find((x: Expense) => x.id === e.id)).toEqual(e);
  });
});

describe('two people at once', () => {
  it('shows one person’s entry to the other, with who and when', async () => {
    const e = expense({ paidBy: 'keerthi' });
    const { revision } = await load('keerthi');
    const r = await change({ kind: 'expense.put', value: e });
    const other = (await house.api(`/api/state?since=${revision}`, { as: 'keerthi' })).body;
    expect(other.state.expenses.at(-1)).toEqual(e);
    expect(other.marks[`expense:${e.id}`]).toEqual(r.body.mark);
    expect(r.body.mark.by).toBe('jinesh');
    expect((await house.api(`/api/state?since=${other.revision}`)).body).toEqual({ revision: other.revision, me: 'jinesh', unchanged: true });
  });
  it('answers a repeated request without adding it twice', async () => {
    const e = expense();
    const first = await change({ kind: 'expense.put', value: e }, 0, 'jinesh', 'same-id');
    const again = await Promise.all([1, 2, 3].map(() => change({ kind: 'expense.put', value: e }, 0, 'jinesh', 'same-id')));
    expect(again.map(r => [r.status, r.body.mark])).toEqual(again.map(() => [200, first.body.mark]));
    expect((await load()).state.expenses.filter((x: Expense) => x.id === e.id)).toHaveLength(1);
  });
  it('stops the second of two edits and says what is there', async () => {
    const e = expense();
    const { mark } = (await change({ kind: 'expense.put', value: e })).body as ChangeReply;
    const both = await Promise.all([
      change({ kind: 'expense.put', value: { ...e, amount: 100 } }, mark.version, 'jinesh'),
      change({ kind: 'expense.put', value: { ...e, amount: 200 } }, mark.version, 'keerthi')
    ]);
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    const lost = both.find(r => r.status === 409)!;
    const now = (await load()).state.expenses.find((x: Expense) => x.id === e.id);
    expect(lost.body.current.value).toEqual(now);
    expect(now.amount).toBe(both[0].status === 200 ? 100 : 200);
  });
  it('does not bring a deleted entry back by an old edit', async () => {
    const e = expense();
    const v1 = (await change({ kind: 'expense.put', value: e })).body.mark.version;
    const gone = (await change({ kind: 'expense.delete', id: e.id }, v1, 'keerthi')).body.mark;
    const r = await change({ kind: 'expense.put', value: { ...e, amount: 5 } }, v1);
    expect([r.status, r.body.current.mark]).toEqual([409, gone]);
    // Undo, made on the deletion itself, does.
    expect((await change({ kind: 'expense.put', value: e }, gone.version, 'keerthi')).status).toBe(200);
  });
  it('protects the plan the same way', async () => {
    const all = await load();
    const p = { ...all.state.plans[0], targetMonths: 7 };
    const v = all.marks[`plan:${p.from}`].version;
    expect((await change({ kind: 'plan.put', value: p }, v)).status).toBe(200);
    expect((await change({ kind: 'plan.put', value: { ...p, targetMonths: 8 } }, v, 'keerthi')).status).toBe(409);
  });
  it('keeps every one of 20 entries made at the same moment', async () => {
    const before = await load();
    const list = Array.from({ length: 20 }, (_, i) => expense({ amount: i + 1 }));
    const r = await Promise.all(list.map((e, i) => change({ kind: 'expense.put', value: e }, 0, i % 2 ? 'jinesh' : 'keerthi')));
    expect(new Set(r.map(x => x.body.revision)).size).toBe(20);
    const after = await load();
    expect(after.revision).toBe(before.revision + 20);
    expect(after.state.expenses).toHaveLength(before.state.expenses.length + 20);
  });
});

describe('export and restore', () => {
  it('gives back exactly the same record and totals', async () => {
    await house.fill(sample);
    const before = await load();
    const file = toBackup(before.state, new Date().toISOString());
    const e = expense({ amount: 99900 });
    await change({ kind: 'expense.put', value: e });
    await change({ kind: 'expense.delete', id: sample.expenses[3].id }, before.marks[`expense:${sample.expenses[3].id}`].version);
    const dirty = await load();
    const month = today.slice(0, 7);
    expect(fundMonth(dirty.state, month)).not.toEqual(fundMonth(before.state, month));
    const r = await house.api('/api/restore', { as: 'keerthi', body: { id: 'restore-1', revision: dirty.revision, state: readBackup(file, today).state } });
    expect(r.status).toBe(200);
    const after = await load();
    expect(after.state).toEqual(before.state);
    expect(fundMonth(after.state, month)).toEqual(fundMonth(sample, month));
    // Pressed twice: nothing happens the second time.
    expect((await house.api('/api/restore', { as: 'keerthi', body: { id: 'restore-1', revision: dirty.revision, state: sample } })).status).toBe(200);
    expect((await load()).revision).toBe(after.revision);
    // An edit made on the record from before the restore must ask first.
    const old = before.marks[`expense:${sample.expenses[0].id}`].version;
    expect((await change({ kind: 'expense.put', value: { ...sample.expenses[0], amount: 1 } }, old)).status).toBe(409);
  });
  it('replaces nothing when something changed after the preview, or the file is bad', async () => {
    const seen = await load();
    await change({ kind: 'expense.put', value: expense() });
    const now = await load();
    expect((await house.api('/api/restore', { body: { id: 'r2', revision: seen.revision, state: sample } })).status).toBe(409);
    const twice = { ...sample, expenses: [...sample.expenses, sample.expenses[0]] };
    for (const state of [twice, { ...sample, plans: [] }, { ...sample, startMonth: 'x' }, {}, null])
      expect((await house.api('/api/restore', { body: { id: 'r3', revision: now.revision, state } })).status).toBe(400);
    expect(await load()).toEqual(now);
  });
  it('takes a big record: 12,000 expenses', async () => {
    const other = await startHousehold();
    const big = { ...sample, expenses: Array.from({ length: 12_000 }, (_, i) => expense({ id: `big-${i}`, amount: i + 1, note: `Entry ${i}` })) };
    await other.fill(big);
    expect((await other.api('/api/state')).body.state).toEqual(big);
    await other.stop();
  });
  it('writes a spreadsheet that adds up and cannot run formulas', () => {
    const tricky = [expense({ note: '=HYPERLINK("http://x")', amount: 5 }), expense({ note: 'Milk, "fresh"', amount: 10050 })];
    const rows = toSpreadsheet({ ...sample, expenses: tricky }, {}).trim().split('\r\n').slice(1);
    expect(rows[0]).toContain('100.50,"Family","Milk, ""fresh"""');
    expect(rows[1]).toContain(`0.05,"Family","'=HYPERLINK(""http://x"")"`);
    // Adding up the whole amount column gives the expenses alone; the starting money has its own.
    const paise = toSpreadsheet(sample, {}).trim().split('\r\n').filter(r => /^\d/.test(r)).reduce((n, r) => n + Math.round(Number(r.split(',')[1]) * 100), 0);
    expect(paise).toBe(sample.expenses.reduce((n, e) => n + e.amount, 0));
  });
  it('puts the starting money at the end of the spreadsheet', () => {
    const s = { ...sample, startBalance: { emergency: 6000050, entertainment: -50, family: 0, other: -120005 } };
    expect(toSpreadsheet(s, {}).trimEnd().split('\r\n').slice(-6)).toEqual([
      '', 'Counts from,,Fund,Starting money in rupees',
      ...[['Emergency', '60000.50'], ['Entertainment', '-0.50'], ['Family', '0.00'], ['Other expenses', '-1200.05']].map(([n, v]) => `${sample.startMonth}-01,,"${n}",${v}`)
    ]);
  });
  it('refuses files that are not backups', () => {
    for (const text of ['', '{', '[]', '{"format":"other"}', '{"format":"family-finance-backup","formatVersion":9}'])
      expect(() => readBackup(text, today)).toThrow();
  });
});

describe('starting money', () => {
  const month = today.slice(0, 7);
  const zero = { emergency: 0, entertainment: 0, family: 0, other: 0 };
  const put = (value: object, base = 0, as = 'jinesh', h = house, id: string = crypto.randomUUID()) =>
    h.api('/api/change', { as, body: { id, base, op: { kind: 'start.put', value } } });
  const fresh = async () => {
    const h = await startHousehold();
    await h.api('/api/state');
    return h;
  };

  it('is saved with who and when, and only once per request', async () => {
    const h = await fresh();
    const before = (await h.api('/api/state')).body;
    expect([before.state.startSet, before.marks['start:1']]).toEqual([undefined, undefined]);
    const value = { startMonth: month, startBalance: { ...zero, emergency: 13200050, family: -5000 }, startSet: true };
    const [a, b] = await Promise.all([put(value, 0, 'keerthi', h, 'one'), put(value, 0, 'keerthi', h, 'one')]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const after = (await h.api('/api/state')).body;
    expect(after.state).toEqual({ ...before.state, ...value });
    expect(after.marks['start:1']).toEqual(a.body.mark);
    expect([a.body.mark.by, after.revision]).toEqual(['keerthi', before.revision + 1]);
    await h.stop();
  });
  it('stops the second of two edits', async () => {
    const h = await fresh();
    const v = { startMonth: month, startBalance: zero, startSet: true };
    const both = await Promise.all([put({ ...v, startBalance: { ...zero, other: 1 } }, 0, 'jinesh', h), put({ ...v, startBalance: { ...zero, other: 2 } }, 0, 'keerthi', h)]);
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    const { state } = (await h.api('/api/state')).body;
    const { current } = both.find(r => r.status === 409)!.body;
    expect(current.value).toEqual({ startMonth: state.startMonth, startBalance: state.startBalance, startSet: true });
    await h.stop();
  });
  it('refuses what it cannot be', async () => {
    const before = await load();
    const base = before.marks['start:1'].version;
    for (const v of [
      { startMonth: sample.startMonth, startBalance: { ...zero, family: 0.5 } }, { startMonth: sample.startMonth, startBalance: { ...zero, family: '5' } },
      { startMonth: sample.startMonth, startBalance: { emergency: 0 } }, { startMonth: sample.startMonth, startBalance: { ...zero, family: 1e15 } },
      { startMonth: '2099-01', startBalance: zero }, { startMonth: '2026-13', startBalance: zero }, { startBalance: zero }
    ])
      expect((await put(v, base)).status, JSON.stringify(v)).toBe(400);
    expect(await load()).toEqual(before);
  });
  it('never leaves an expense or a move before the first month', async () => {
    const h = await startHousehold();
    const old = addMonths(month, -2);
    const e = expense({ date: `${old}-10` });
    const m = { id: 'm1', amount: 100, from: 'other', to: 'family', month: old };
    await h.fill({ ...sample, startMonth: old, plans: [{ ...sample.plans[0], from: old }], expenses: [e], moves: [m] });
    const get = async () => (await h.api('/api/state')).body;
    const send = (op: object, base = 0) => h.api('/api/change', { body: { id: crypto.randomUUID(), base, op } });
    const later = { startMonth: month, startBalance: zero, startSet: true };
    let s = await get();
    let r = await put(later, s.marks['start:1'].version, 'jinesh', h);
    expect([r.status, r.body.message]).toEqual([400, 'There are expenses or moves from before that month, and they would stop counting']);
    const gone = (await send({ kind: 'expense.delete', id: e.id }, s.marks[`expense:${e.id}`].version)).body.mark.version;
    expect((await put(later, s.marks['start:1'].version, 'jinesh', h)).status).toBe(400); // the move is still there
    await send({ kind: 'move.delete', id: 'm1' }, s.marks['move:m1'].version);
    r = await put(later, s.marks['start:1'].version, 'jinesh', h);
    expect(r.status).toBe(200);
    // Bringing the deleted ones back would hide them, so it is refused too.
    expect((await send({ kind: 'expense.put', value: e }, gone)).status).toBe(400);
    s = await get();
    expect([s.state.startMonth, s.state.expenses, s.state.plans.length]).toEqual([month, [], 1]);
    // The older plan still counts, and a backup with it can be restored.
    expect(readBackup(toBackup(s.state, ''), today).state).toEqual(s.state);
    await h.stop();
  });
  it('keeps that rule when an old expense and a later start arrive together', async () => {
    for (let i = 0; i < 6; i++) {
      const h = await startHousehold();
      const old = addMonths(month, -1);
      await h.fill({ ...sample, startMonth: old, expenses: [] });
      const base = (await h.api('/api/state')).body.marks['start:1'].version;
      const r = await Promise.all([
        put({ startMonth: month, startBalance: zero, startSet: true }, base, 'keerthi', h),
        h.api('/api/change', { body: { id: 'x', base: 0, op: { kind: 'expense.put', value: expense({ date: `${old}-03` }) } } })
      ]);
      expect(r.map((x: { status: number }) => x.status).sort()).toEqual([200, 400]);
      await h.stop();
    }
  });
  it('carries through a backup, and takes one from before it existed', async () => {
    const h = await fresh();
    const s = { ...sample, startSet: true as const, startBalance: { ...zero, emergency: 50000000, other: -100 } };
    await h.fill(readBackup(toBackup(s, ''), today).state);
    const a = (await h.api('/api/state')).body;
    expect(a.state).toEqual(s);
    const old = JSON.stringify({ format: 'family-finance-backup', formatVersion: 1, savedAt: '', record: sample });
    expect(old).not.toContain('startSet');
    await h.fill(readBackup(old, today).state);
    expect((await h.api('/api/state')).body.state).toEqual(sample);
    // An edit begun before the restore asks first.
    expect((await put({ startMonth: s.startMonth, startBalance: zero }, a.marks['start:1'].version, 'jinesh', h)).status).toBe(409);
    await h.stop();
  });
  it('is added to a database that already holds data, without touching it', async () => {
    const e = expense();
    const h = await startHousehold({
      oldData: async (db: any) => {
        await db.prepare("INSERT INTO meta VALUES (1, 7, ?1, ?2)").bind(sample.startMonth, JSON.stringify(sample.startBalance)).run();
        await db.prepare("INSERT INTO plans VALUES (?1, ?2, 1, 0, 'jinesh', '2026-01-01')").bind(sample.plans[0].from, JSON.stringify(sample.plans[0])).run();
        await db.prepare("INSERT INTO expenses (id, amount, fund, note, paid_by, date, version, changed_by, changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 7, 'keerthi', '2026-01-02')")
          .bind(e.id, e.amount, e.fund, e.note, e.paidBy, e.date).run();
      }
    });
    const before = (await h.api('/api/state')).body;
    expect(before.revision).toBe(7);
    expect(before.state).toEqual({ ...sample, expenses: [e] });
    expect(before.marks[`expense:${e.id}`]).toEqual({ version: 7, by: 'keerthi', at: '2026-01-02' });
    expect((await put({ startMonth: sample.startMonth, startBalance: { ...zero, emergency: 100 }, startSet: true }, 0, 'jinesh', h)).status).toBe(200);
    const after = (await h.api('/api/state')).body;
    expect([after.revision, after.state.expenses, after.state.startBalance.emergency]).toEqual([8, [e], 100]);
    await h.stop();
  });
});

it('starts empty for a new household, once, even when both open it together', async () => {
  const other = await startHousehold();
  const [a, b] = await Promise.all([other.api('/api/state', { as: 'jinesh' }), other.api('/api/state', { as: 'keerthi' })]);
  expect([a.status, b.status]).toEqual([200, 200]);
  expect(a.body.state).toEqual(b.body.state);
  expect([a.body.state.expenses, a.body.state.plans.length, a.body.notice]).toEqual([[], 1, undefined]);
  await other.stop();
});
void [AUD, TEAM];
