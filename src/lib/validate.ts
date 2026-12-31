import { FUND_IDS, PERSON_IDS } from '../data/funds';
import type { Op } from './api';
import { addDays, daysInMonth, monthOf } from './dates';
import { MAX_PAISE } from './money';
import { checkSplit, perFund } from './plan';
import type { DateKey, Expense, FinanceState, FixedCost, FundId, Move, MonthKey, PerFund, PersonId, PlanVersion, Split, StartingMoney } from './types';

/** Rebuilds everything from unknown input, field by field, so nothing unexpected gets through. */
export class Invalid extends Error {}

export interface Limits {
  startMonth: MonthKey;
  today: DateKey;
}

const no = (message: string): never => {
  throw new Invalid(message);
};
const object = (v: unknown, what: string): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : no(`${what} is missing`);
const list = (v: unknown, what: string, max: number): unknown[] =>
  !Array.isArray(v) ? no(`${what} is missing`) : v.length > max ? no(`${what} has more than ${max} entries`) : v;
const whole = (v: unknown, what: string, min: number, max: number): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v + 0 : no(`${what} is not a valid whole number`);
const text = (v: unknown, what: string, max: number, min = 0): string =>
  typeof v === 'string' && v.length >= min && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) ? v : no(`${what} is not valid text`);
export const readId = (v: unknown, what = 'Id'): string =>
  typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : no(`${what} is not valid`);
const fund = (v: unknown, what: string): FundId => FUND_IDS.find(f => f === v) ?? no(`${what} is not one of the four funds`);
const person = (v: unknown): PersonId => PERSON_IDS.find(p => p === v) ?? no('Paid by is not one of the two people');

const isMonth = (v: unknown): v is string => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const month = (v: unknown, what: string, l: Limits): MonthKey => {
  if (!isMonth(v)) return no(`${what} is not a month`);
  // A day of room, because two devices can be on either side of midnight.
  return v >= l.startMonth && v <= monthOf(addDays(l.today, 1)) ? v : no(`${what} is outside this record`);
};
const date = (v: unknown, l: Limits): DateKey => {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v) || !isMonth(monthOf(v))) return no('Date is not valid');
  const day = Number(v.slice(8));
  if (day < 1 || day > daysInMonth(monthOf(v))) return no('Date is not valid');
  return v >= `${l.startMonth}-01` && v <= addDays(l.today, 1) ? v : no('Date is outside this record');
};
const amounts = (v: unknown, what: string, min: number, max: number): PerFund<number> => {
  const o = object(v, what);
  return perFund(id => whole(o[id], what, min, max));
};

export function readExpense(v: unknown, l: Limits): Expense {
  const o = object(v, 'Expense');
  return {
    id: readId(o.id),
    amount: whole(o.amount, 'Amount', 1, MAX_PAISE),
    fund: fund(o.fund, 'Fund'),
    note: text(o.note, 'Note', 80).trim(),
    paidBy: person(o.paidBy),
    date: date(o.date, l)
  };
}

export function readMove(v: unknown, l: Limits): Move {
  const o = object(v, 'Move');
  const [from, to] = [fund(o.from, 'From'), fund(o.to, 'To')];
  if (from === to) no('A move needs two different funds');
  return { id: readId(o.id), amount: whole(o.amount, 'Amount', 1, MAX_PAISE), from, to, month: month(o.month, 'Month', l) };
}

function readSplit(v: unknown): Split {
  const o = object(v, 'Split');
  if (o.mode === 'percent') return { mode: 'percent', percent: amounts(o.percent, 'Split', 0, 10_000) };
  if (o.mode === 'amount') return { mode: 'amount', amount: amounts(o.amount, 'Split', 0, MAX_PAISE) };
  return no('Split is not valid');
}

export function readStart(v: unknown, today: DateKey): StartingMoney {
  const o = object(v, 'Starting money');
  // A day of room, as for other months.
  const startMonth = isMonth(o.startMonth) && o.startMonth <= monthOf(addDays(today, 1)) ? o.startMonth : no('First month is not valid');
  return {
    startMonth,
    startBalance: amounts(o.startBalance, 'Starting balance', -MAX_PAISE, MAX_PAISE),
    ...(o.startSet === true && { startSet: true as const })
  };
}

export function readPlan(v: unknown, l: Limits): PlanVersion {
  const o = object(v, 'Plan');
  const salaries = object(o.salaries, 'Salaries');
  const fixedCosts = list(o.fixedCosts, 'Fixed costs', 60).map((c): FixedCost => {
    const cost = object(c, 'Fixed cost');
    if (typeof cost.essential !== 'boolean') no('Essential is not yes or no');
    return {
      id: readId(cost.id),
      name: text(cost.name, 'Name of fixed cost', 40, 1),
      amount: whole(cost.amount, 'Fixed cost', 0, MAX_PAISE),
      essential: cost.essential as boolean
    };
  });
  const plan: PlanVersion = {
    // A plan may be older than the first month: it stays in force when the start moves later.
    from: month(o.from, 'Plan month', { ...l, startMonth: '2000-01' }),
    salaries: {
      jinesh: whole(salaries.jinesh, 'Salary', 0, MAX_PAISE),
      keerthi: whole(salaries.keerthi, 'Salary', 0, MAX_PAISE)
    },
    fixedCosts,
    split: readSplit(o.split),
    everydayEssentials: whole(o.everydayEssentials, 'Everyday essentials', 0, MAX_PAISE),
    targetMonths: whole(o.targetMonths, 'Months to cover', 0, 99)
  };
  if (!checkSplit(plan).ok) no('The split is more than there is to share');
  return plan;
}

export function readOp(v: unknown, l: Limits): Op {
  const o = object(v, 'Change');
  switch (o.kind) {
    case 'expense.put':
      return { kind: o.kind, value: readExpense(o.value, l) };
    case 'move.put':
      return { kind: o.kind, value: readMove(o.value, l) };
    case 'plan.put':
      return { kind: o.kind, value: readPlan(o.value, l) };
    case 'expense.delete':
    case 'move.delete':
      return { kind: o.kind, id: readId(o.id) };
    case 'plan.delete':
      return isMonth(o.from) ? { kind: o.kind, from: o.from } : no('Plan month is not valid');
    case 'start.put':
      return { kind: o.kind, value: readStart(o.value, l.today) };
    default:
      return no('This kind of change is not known');
  }
}

/** A whole record, from a backup. */
export function readState(v: unknown, today: DateKey): FinanceState {
  const o = object(v, 'Record');
  const start = readStart(o, today);
  const l = { startMonth: start.startMonth, today };
  const state: FinanceState = {
    ...start,
    plans: list(o.plans, 'Plans', 1200).map(p => readPlan(p, l)).sort((a, b) => a.from.localeCompare(b.from)),
    expenses: list(o.expenses, 'Expenses', 50_000).map(e => readExpense(e, l)),
    moves: list(o.moves, 'Moves', 10_000).map(m => readMove(m, l))
  };
  if (!state.plans.length) no('There is no saving plan in it');
  for (const [what, ids] of [
    ['expense', state.expenses.map(e => e.id)],
    ['move', state.moves.map(m => m.id)],
    ['plan', state.plans.map(p => p.from)]
  ] as const)
    if (new Set(ids).size !== ids.length) no(`The same ${what} is in it twice`);
  return state;
}

/** Empty record for a household that has just started. */
export const emptyState = (today: DateKey): FinanceState => ({
  startMonth: monthOf(today),
  startBalance: perFund(() => 0),
  plans: [
    {
      from: monthOf(today),
      salaries: { jinesh: 0, keerthi: 0 },
      fixedCosts: [],
      split: { mode: 'percent', percent: { emergency: 3000, entertainment: 1000, family: 4000, other: 2000 } },
      everydayEssentials: 0,
      targetMonths: 6
    }
  ],
  expenses: [],
  moves: []
});
