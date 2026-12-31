import { describe, expect, it } from 'vitest';
import type { Expense, FinanceState, PerFund, PlanVersion } from './types';
import { formatRupees, groupIndian, parsePercent, parseRupees, toInput } from './money';
import { addMonths, dayName, daysInMonth, daysLeft, monthRange } from './dates';
import { checkSplit, convertSplit, emergencyGoal, fitSplit, monthPlan, planFor, savePlan, sumFunds } from './plan';
import { filterExpenses, frequentNotes, byDay, fundMonth, leftToSpend, perDay, recordsBefore, spentByMonth, total } from './ledger';
import { sampleState } from '../data/sample';

const rs = (n: number) => n * 100;
const funds = (emergency: number, entertainment: number, family: number, other: number): PerFund<number> => ({
  emergency, entertainment, family, other
});
const plan = (over: Partial<PlanVersion> = {}): PlanVersion => ({
  from: '2026-10',
  salaries: { jinesh: rs(60000), keerthi: rs(55000) },
  fixedCosts: [{ id: 'a', name: 'Rent', amount: rs(35000), essential: true }],
  split: { mode: 'percent', percent: funds(3000, 1000, 4000, 2000) },
  everydayEssentials: rs(20000),
  targetMonths: 6,
  ...over
});
const spend = (date: string, rupees: number, fund: Expense['fund'], id = date + fund + rupees): Expense => ({
  id, date, fund, amount: Math.round(rupees * 100), note: 'x', paidBy: 'jinesh'
});
const state = (over: Partial<FinanceState> = {}): FinanceState => ({
  startMonth: '2026-10', startBalance: funds(0, 0, 0, 0), plans: [plan()], expenses: [], moves: [], ...over
});

describe('money', () => {
  it('groups the Indian way', () => {
    expect([0, 999, 1000, 99999, 100000, 12345678].map(groupIndian)).toEqual([
      '0', '999', '1,000', '99,999', '1,00,000', '1,23,45,678'
    ]);
  });
  it('shows paise only when there are some', () => {
    expect(formatRupees(rs(115000))).toBe('₹1,15,000');
    expect(formatRupees(187550)).toBe('₹1,875.50');
    expect(formatRupees(5)).toBe('₹0.05');
    expect(formatRupees(-rs(1150))).toBe('−₹1,150');
  });
  it('reads typed amounts exactly', () => {
    expect(parseRupees('1,250')).toBe(125000);
    expect(parseRupees('₹ 0.29')).toBe(29); // 0.29 * 100 is 28.999… as a decimal
    expect(parseRupees('1.1')).toBe(110);
    expect(parseRupees('.5')).toBe(50);
    for (const bad of ['', '.', '-5', '1.234', 'abc', '1e5', '99999999999']) expect(parseRupees(bad)).toBeNull();
  });
  it('goes back to input text', () => {
    expect(toInput(125000)).toBe('1250');
    expect(toInput(187550)).toBe('1875.50');
  });
  it('reads percentages from 0 to 100', () => {
    expect(parsePercent('33.33')).toBe(3333);
    expect(parsePercent('100')).toBe(10000);
    expect(parsePercent('101')).toBeNull();
  });
  it('adds ten lots of 10 paise to exactly 1 rupee', () => {
    expect(total(Array.from({ length: 10 }, (_, i) => spend('2026-10-01', 0.1, 'family', String(i))))).toBe(100);
  });
});

describe('dates', () => {
  it('crosses years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthRange('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
  });
  it('counts days', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysLeft('2026-12-31')).toBe(1);
    expect(daysLeft('2026-12-01')).toBe(31);
    expect(dayName('2026-12-31', '2027-01-01')).toBe('Yesterday');
  });
});

describe('monthly plan', () => {
  it('matches the worked example in PLAN.md', () => {
    const r = monthPlan(plan());
    expect([r.income, r.fixed, r.toShare]).toEqual([rs(115000), rs(35000), rs(80000)]);
    expect(r.shares).toEqual(funds(rs(24000), rs(8000), rs(32000), rs(16000)));
    expect([r.unassigned, r.shortfall, r.excess]).toEqual([0, 0, 0]);
  });
  it('never loses a rupee or a paisa', () => {
    for (let paise = 0; paise < 5000; paise += 7) {
      const p = plan({
        salaries: { jinesh: paise, keerthi: 1 }, fixedCosts: [],
        split: { mode: 'percent', percent: funds(3333, 3333, 3334, 0) }
      });
      const r = monthPlan(p);
      expect(sumFunds(r.shares)).toBe(paise + 1);
      expect(r.unassigned).toBe(0);
    }
  });
  it('gives the spare rupee to the biggest fraction', () => {
    // 100 rupees at 33.33 / 33.33 / 33.34 is 33.33, 33.33 and 33.34.
    const r = monthPlan(plan({
      salaries: { jinesh: rs(100), keerthi: 0 }, fixedCosts: [],
      split: { mode: 'percent', percent: funds(3333, 3333, 3334, 0) }
    }));
    expect(r.shares).toEqual(funds(rs(33), rs(33), rs(34), 0));
  });
  it('gives nothing with no salary, and shows the shortfall', () => {
    const r = monthPlan(plan({ salaries: { jinesh: 0, keerthi: 0 } }));
    expect(r.shares).toEqual(funds(0, 0, 0, 0));
    expect([r.toShare, r.shortfall]).toEqual([0, rs(35000)]);
    expect(checkSplit(plan({ salaries: { jinesh: 0, keerthi: 0 } })).ok).toBe(true);
  });
  it('works with one salary', () => {
    const r = monthPlan(plan({ salaries: { jinesh: 0, keerthi: rs(55000) } }));
    expect(r.shares).toEqual(funds(rs(6000), rs(2000), rs(8000), rs(4000)));
  });
  it('keeps the rest in view under 100%', () => {
    const p = plan({ split: { mode: 'percent', percent: funds(3000, 1000, 4000, 1000) } });
    expect(checkSplit(p)).toEqual({ ok: true, unassigned: rs(8000) });
  });
  it('refuses more than 100% and can scale it', () => {
    const p = plan({ split: { mode: 'percent', percent: funds(5000, 2500, 2500, 2500) } });
    expect(checkSplit(p)).toEqual({ ok: false, overPercent: 2500 });
    expect(fitSplit(p.split, rs(80000))).toEqual({ mode: 'percent', percent: funds(4000, 2000, 2000, 2000) });
  });
  it('refuses amounts above what there is, and can scale them', () => {
    const p = plan({ split: { mode: 'amount', amount: funds(rs(50000), rs(10000), rs(30000), rs(10000)) } });
    expect(checkSplit(p)).toEqual({ ok: false, overAmount: rs(20000) });
    expect(fitSplit(p.split, rs(80000))).toEqual({
      mode: 'amount', amount: funds(rs(40000), rs(8000), rs(24000), rs(8000))
    });
    expect(fitSplit(p.split, 0)).toEqual({ mode: 'amount', amount: funds(0, 0, 0, 0) });
  });
  it('turns percentages into amounts and back', () => {
    const p = plan();
    const amounts = convertSplit(p.split, rs(80000), 'amount');
    expect(amounts).toEqual({ mode: 'amount', amount: funds(rs(24000), rs(8000), rs(32000), rs(16000)) });
    expect(convertSplit(amounts, rs(80000), 'percent')).toEqual(p.split);
  });
  it('changes a salary from its month on only', () => {
    const plans = savePlan([plan()], plan({ from: '2026-12', salaries: { jinesh: rs(70000), keerthi: rs(55000) } }));
    expect(monthPlan(planFor(plans, '2026-11')).toShare).toBe(rs(80000));
    expect(monthPlan(planFor(plans, '2026-12')).toShare).toBe(rs(90000));
    expect(monthPlan(planFor(plans, '2027-05')).toShare).toBe(rs(90000));
    expect(savePlan(plans, plan({ from: '2026-12' }))).toHaveLength(2);
  });
});

describe('emergency target', () => {
  it('matches the worked example in PLAN.md', () => {
    const g = emergencyGoal(plan(), rs(132000), rs(24000), '2026-12');
    expect(g).toEqual({
      essentialMonth: rs(55000), target: rs(330000), remaining: rs(198000), monthsToGo: 9, doneBy: '2027-09'
    });
  });
  it('leaves out costs that are not essential', () => {
    const p = plan({ fixedCosts: [{ id: 'b', name: 'Club', amount: rs(1000), essential: false }] });
    expect(emergencyGoal(p, 0, 0, '2026-12')).toMatchObject({ target: rs(120000), monthsToGo: null, doneBy: null });
  });
  it('is done when reached', () => {
    expect(emergencyGoal(plan(), rs(400000), rs(24000), '2026-12')).toMatchObject({ remaining: 0, monthsToGo: 0 });
  });
});

describe('fund balances', () => {
  it('carries leftovers forward', () => {
    const s = state({ expenses: [spend('2026-10-05', 30000, 'family')] });
    expect(fundMonth(s, '2026-10').family.balance).toBe(rs(2000));
    expect(fundMonth(s, '2026-11').family).toEqual({
      carried: rs(2000), share: rs(32000), moved: 0, spent: 0, balance: rs(34000)
    });
  });
  it('pays back an overspent month from the next share', () => {
    const s = state({ expenses: [spend('2026-10-05', 9500, 'entertainment')] });
    expect(fundMonth(s, '2026-10').entertainment.balance).toBe(-rs(1500));
    expect(fundMonth(s, '2026-11').entertainment.balance).toBe(rs(6500));
  });
  it('covers overspending by moving money, without making any', () => {
    const s = state({ expenses: [spend('2026-10-05', 9500, 'entertainment')] });
    const before = fundMonth(s, '2026-10');
    const after = fundMonth(
      { ...s, moves: [{ id: 'm', amount: rs(1500), from: 'family', to: 'entertainment', month: '2026-10' }] }, '2026-10'
    );
    expect(after.entertainment.balance).toBe(0);
    expect(after.family.balance).toBe(rs(30500));
    const sum = (f: typeof before) => Object.values(f).reduce((n, x) => n + x.balance, 0);
    expect(sum(after)).toBe(sum(before));
  });
  it('still spends old balances with no salary', () => {
    const s = state({
      plans: [plan(), plan({ from: '2026-11', salaries: { jinesh: 0, keerthi: 0 } })],
      expenses: [spend('2026-11-02', 5000, 'family')]
    });
    expect(fundMonth(s, '2026-11').family).toMatchObject({ carried: rs(32000), share: 0, balance: rs(27000) });
  });
  it('subtracts an overspent fund from what is left, and leaves Emergency out', () => {
    const s = state({ expenses: [spend('2026-10-05', 9500, 'entertainment')] });
    expect(leftToSpend(fundMonth(s, '2026-10'))).toBe(rs(-1500 + 32000 + 16000));
  });
  it('gives whole rupees a day', () => {
    expect(perDay(rs(1000), 3)).toBe(rs(333));
    expect(perDay(-rs(5), 3)).toBe(0);
  });
});

describe('starting money', () => {
  const at = (s: FinanceState, month = '2026-12') => {
    const f = fundMonth(s, month);
    return [f.emergency.balance, f.entertainment.balance, f.family.balance, f.other.balance].map(n => n / 100);
  };
  const goal = (s: FinanceState) => {
    const f = fundMonth(s, '2026-12').emergency;
    return emergencyGoal(s.plans[0], f.balance, f.share, '2026-12');
  };
  // One month's shares are 24,000 / 8,000 / 32,000 / 16,000 and the target is 3,30,000.
  const december = (...start: [number, number, number, number]) =>
    state({ startMonth: '2026-12', startBalance: funds(...(start.map(rs) as typeof start)), expenses: [spend('2026-12-05', 1500.5, 'family')] });

  it('starts from zero', () => {
    expect(at(december(0, 0, 0, 0))).toEqual([24000, 8000, 30499.5, 16000]);
  });
  it('adds what was there, once', () => {
    expect(at(december(132000, 1000, 500, 250.25))).toEqual([156000, 9000, 30999.5, 16250.25]);
    // 3,30,000 − 1,56,000 = 1,74,000; ÷ 24,000 = 7.25, so 8 months
    expect(goal(december(132000, 0, 0, 0))).toMatchObject({ remaining: rs(174000), monthsToGo: 8, doneBy: '2027-08' });
  });
  it('knows a fund above the target is done', () => {
    expect(at(december(500000, 0, 0, 0))[0]).toBe(524000);
    expect(goal(december(500000, 0, 0, 0))).toMatchObject({ remaining: 0, monthsToGo: 0 });
  });
  it('pays an overspent fund back from its next share', () => {
    expect(at(december(0, -10000, -5000, 0))).toEqual([24000, -2000, 25499.5, 16000]);
  });
  it('changing the amount later moves every month by the same sum', () => {
    const s = sampleState('2026-12-31');
    const more = { ...s, startBalance: { ...s.startBalance, emergency: rs(75000) } };
    for (const m of ['2026-10', '2026-11', '2026-12']) expect(at(more, m)[0] - at(s, m)[0]).toBe(15000);
  });
  it('an earlier first month adds its shares, a later one drops them', () => {
    const s = december(0, 0, 0, 0);
    expect(at({ ...s, startMonth: '2026-11' })).toEqual([48000, 16000, 62499.5, 32000]);
    expect(at({ ...s, startMonth: '2026-10' })).toEqual([72000, 24000, 94499.5, 48000]);
  });
  it('an older plan stays in force when the start moves later', () => {
    expect(monthPlan(planFor(december(0, 0, 0, 0).plans, '2026-12')).shares.family).toBe(rs(32000));
  });
  it('finds what would stop counting', () => {
    const s = state({ expenses: [spend('2026-10-31', 1, 'other'), spend('2026-11-01', 1, 'other')], moves: [{ id: 'm', amount: 1, from: 'other', to: 'family', month: '2026-11' }] });
    expect(recordsBefore(s, '2026-10')).toEqual({ expenses: 0, moves: 0, first: null });
    expect(recordsBefore(s, '2026-11')).toEqual({ expenses: 1, moves: 0, first: '2026-10' });
    expect(recordsBefore(s, '2026-12')).toEqual({ expenses: 2, moves: 1, first: '2026-10' });
  });
});

describe('expense list', () => {
  const list: Expense[] = [
    { id: '1', amount: 100, fund: 'family', note: 'Groceries', paidBy: 'keerthi', date: '2026-12-01' },
    { id: '2', amount: 200, fund: 'other', note: 'Petrol', paidBy: 'jinesh', date: '2026-12-01' },
    { id: '3', amount: 300, fund: 'family', note: 'groceries', paidBy: 'jinesh', date: '2026-11-30' }
  ];
  it('filters and sorts newest first', () => {
    expect(filterExpenses(list, {}).map(e => e.id)).toEqual(['2', '1', '3']);
    expect(filterExpenses(list, { month: '2026-12', fund: 'family' }).map(e => e.id)).toEqual(['1']);
    expect(filterExpenses(list, { paidBy: 'jinesh', text: 'GROC' }).map(e => e.id)).toEqual(['3']);
  });
  it('adds up each month under the same filters', () => {
    expect(spentByMonth(list, ['2026-11', '2026-12'], { fund: 'family' })).toEqual([
      { month: '2026-12', spent: 100 }, { month: '2026-11', spent: 300 }
    ]);
  });
  it('groups by day', () => {
    expect(byDay(filterExpenses(list, {})).map(d => [d.date, d.list.length])).toEqual([['2026-12-01', 2], ['2026-11-30', 1]]);
  });
  it('finds the notes used most', () => {
    expect(frequentNotes(list, 1)).toEqual([{ note: 'Groceries', fund: 'family' }]);
  });
});

describe('sample figures', () => {
  it('match the sums done by hand', () => {
    const s = sampleState('2026-12-31');
    const f = fundMonth(s, '2026-12');
    // Emergency: 60,000 + 3 × 24,000 − 3,500
    expect(f.emergency.balance).toBe(rs(128500));
    // Entertainment: 24,000 − 7,200 − 8,500 − 9,450
    expect(f.entertainment.balance).toBe(-rs(1150));
    // Family: 96,000 − 29,400 − 30,850 − 23,475.50
    expect(f.family.balance).toBe(1227450);
    // Other: 48,000 − 11,500 − 13,900 − 7,490
    expect(f.other.balance).toBe(rs(15110));
    // −1,150 + 12,274.50 + 15,110
    expect(leftToSpend(f)).toBe(2623450);
  });
  it('are never in the future', () => {
    for (const today of ['2026-12-31', '2027-01-01', '2027-02-10', '2027-02-28']) {
      expect(sampleState(today).expenses.every(e => e.date <= today)).toBe(true);
    }
  });
});
