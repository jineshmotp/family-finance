import { FUND_IDS, SPENDING_FUNDS } from '../data/funds';
import type { Expense, FinanceState, FundId, MonthKey, Paise, PerFund, PersonId } from './types';
import { monthOf, monthRange } from './dates';
import { monthPlan, perFund, planFor } from './plan';

export interface FundMonth {
  /** Balance brought in from earlier months. */
  carried: Paise;
  share: Paise;
  /** Moved in minus moved out. */
  moved: Paise;
  spent: Paise;
  balance: Paise;
}

/** Every fund for one month, worked out from the records. */
export function fundMonth(state: FinanceState, month: MonthKey): PerFund<FundMonth> {
  const out = perFund<FundMonth>(id => ({
    carried: state.startBalance[id],
    share: 0,
    moved: 0,
    spent: 0,
    balance: state.startBalance[id]
  }));
  for (const m of monthRange(state.startMonth, month)) {
    const { shares } = monthPlan(planFor(state.plans, m));
    for (const id of FUND_IDS) out[id] = { carried: out[id].balance, share: shares[id], moved: 0, spent: 0, balance: 0 };
    for (const e of state.expenses) if (monthOf(e.date) === m) out[e.fund].spent += e.amount;
    for (const v of state.moves) {
      if (v.month !== m) continue;
      out[v.from].moved -= v.amount;
      out[v.to].moved += v.amount;
    }
    for (const id of FUND_IDS) {
      const f = out[id];
      f.balance = f.carried + f.share + f.moved - f.spent;
    }
  }
  return out;
}

/** Expenses and moves from before a month. If the record started there, they would stop counting. */
export function recordsBefore(state: FinanceState, month: MonthKey): { expenses: number; moves: number; first: MonthKey | null } {
  const expenses = state.expenses.map(e => monthOf(e.date)).filter(m => m < month);
  const moves = state.moves.map(m => m.month).filter(m => m < month);
  return { expenses: expenses.length, moves: moves.length, first: [...expenses, ...moves].sort()[0] ?? null };
}

/** Left across the three spending funds. An overspent fund brings it down. */
export const leftToSpend = (funds: PerFund<FundMonth>): Paise =>
  SPENDING_FUNDS.reduce((sum, id) => sum + funds[id].balance, 0);

/** Whole rupees a day for the days left, never below zero. */
export const perDay = (left: Paise, days: number): Paise =>
  left > 0 && days > 0 ? Math.floor(left / days / 100) * 100 : 0;

export interface ExpenseFilter {
  month?: MonthKey;
  fund?: FundId;
  paidBy?: PersonId;
  text?: string;
}

/** Newest first. Expenses added later on the same day come first. */
export function filterExpenses(expenses: Expense[], f: ExpenseFilter): Expense[] {
  const words = f.text?.trim().toLowerCase();
  return expenses
    .map((e, order) => ({ e, order }))
    .filter(
      ({ e }) =>
        (!f.month || monthOf(e.date) === f.month) &&
        (!f.fund || e.fund === f.fund) &&
        (!f.paidBy || e.paidBy === f.paidBy) &&
        (!words || e.note.toLowerCase().includes(words))
    )
    .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.order - a.order)
    .map(({ e }) => e);
}

export const total = (expenses: Expense[]): Paise => expenses.reduce((sum, e) => sum + e.amount, 0);

/** The notes used most, newest first on a tie, each with the fund it last came from. */
export function frequentNotes(expenses: Expense[], count: number): { note: string; fund: FundId }[] {
  const seen = new Map<string, { note: string; fund: FundId; uses: number }>();
  for (const e of filterExpenses(expenses, {})) {
    const key = e.note.trim().toLowerCase();
    if (!key) continue;
    const entry = seen.get(key);
    if (entry) entry.uses += 1;
    else seen.set(key, { note: e.note.trim(), fund: e.fund, uses: 1 });
  }
  return [...seen.values()]
    .sort((a, b) => b.uses - a.uses)
    .slice(0, count)
    .map(({ note, fund }) => ({ note, fund }));
}

/** What was spent in each month under the same filters, newest month first. */
export function spentByMonth(expenses: Expense[], months: MonthKey[], f: Omit<ExpenseFilter, 'month'>) {
  const list = filterExpenses(expenses, f);
  return [...months].reverse().map(month => ({ month, spent: total(list.filter(e => monthOf(e.date) === month)) }));
}

/** Splits an already sorted list into days, keeping its order. */
export function byDay(expenses: Expense[]): { date: string; list: Expense[] }[] {
  const days: { date: string; list: Expense[] }[] = [];
  for (const e of expenses) {
    const last = days.at(-1);
    if (last?.date === e.date) last.list.push(e);
    else days.push({ date: e.date, list: [e] });
  }
  return days;
}
