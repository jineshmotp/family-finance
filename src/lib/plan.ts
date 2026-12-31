import { FUND_IDS } from '../data/funds';
import type { BasisPoints, MonthKey, Paise, PerFund, PlanVersion, Split } from './types';
import { addMonths } from './dates';

export const FULL: BasisPoints = 10_000;

export const perFund = <T>(make: (id: (typeof FUND_IDS)[number]) => T): PerFund<T> =>
  Object.fromEntries(FUND_IDS.map(id => [id, make(id)])) as PerFund<T>;

export const sumFunds = (values: PerFund<number>) => FUND_IDS.reduce((sum, id) => sum + values[id], 0);

/**
 * Shares `total` by weight in whole units, giving left-over units to the biggest fractions.
 * The result always adds up to `total` when the weights are not all zero.
 */
export function shareByWeight(total: number, weights: PerFund<number>): PerFund<number> {
  const sum = sumFunds(weights);
  if (sum <= 0 || total <= 0) return perFund(() => 0);
  const parts = FUND_IDS.map((id, order) => {
    // BigInt: total × weight can pass the safe integer limit when weights are amounts.
    const product = BigInt(total) * BigInt(weights[id]);
    return { id, order, whole: Number(product / BigInt(sum)), rest: Number(product % BigInt(sum)) };
  });
  let left = total - parts.reduce((n, p) => n + p.whole, 0);
  for (const p of [...parts].sort((a, b) => b.rest - a.rest || a.order - b.order)) {
    if (left <= 0) break;
    p.whole += 1;
    left -= 1;
  }
  return Object.fromEntries(parts.map(p => [p.id, p.whole])) as PerFund<number>;
}

export interface MonthPlan {
  income: Paise;
  fixed: Paise;
  toShare: Paise;
  shortfall: Paise;
  shares: PerFund<Paise>;
  /** Money to share that is in no fund. */
  unassigned: Paise;
  /** How far typed amounts go past the money to share. */
  excess: Paise;
}

function shareOut(toShare: Paise, split: Split): PerFund<Paise> {
  if (split.mode === 'amount') return split.amount;
  const total = sumFunds(split.percent);
  const rupees = Math.floor(toShare / 100);
  const assigned = Math.floor((rupees * Math.min(total, FULL)) / FULL);
  const shares = shareByWeight(assigned, split.percent);
  const inPaise = perFund(id => shares[id] * 100);
  const last = [...FUND_IDS].reverse().find(id => split.percent[id] > 0);
  if (total >= FULL && last) inPaise[last] += toShare % 100;
  return inPaise;
}

export function monthPlan(plan: Pick<PlanVersion, 'salaries' | 'fixedCosts' | 'split'>): MonthPlan {
  const income = plan.salaries.jinesh + plan.salaries.keerthi;
  const fixed = plan.fixedCosts.reduce((sum, c) => sum + c.amount, 0);
  const toShare = Math.max(0, income - fixed);
  const shares = shareOut(toShare, plan.split);
  const assigned = sumFunds(shares);
  return {
    income,
    fixed,
    toShare,
    shortfall: Math.max(0, fixed - income),
    shares,
    unassigned: Math.max(0, toShare - assigned),
    excess: Math.max(0, assigned - toShare)
  };
}

export type SplitCheck =
  | { ok: true; unassigned: Paise }
  | { ok: false; overPercent: BasisPoints }
  | { ok: false; overAmount: Paise };

export function checkSplit(plan: Pick<PlanVersion, 'salaries' | 'fixedCosts' | 'split'>): SplitCheck {
  if (plan.split.mode === 'percent') {
    const over = sumFunds(plan.split.percent) - FULL;
    if (over > 0) return { ok: false, overPercent: over };
  }
  const result = monthPlan(plan);
  return result.excess > 0 ? { ok: false, overAmount: result.excess } : { ok: true, unassigned: result.unassigned };
}

/** Scales the split so it uses exactly what there is to share, keeping the proportions. */
export function fitSplit(split: Split, toShare: Paise): Split {
  if (split.mode === 'percent') return { mode: 'percent', percent: shareByWeight(FULL, split.percent) };
  return { mode: 'amount', amount: shareByWeight(toShare, split.amount) };
}

/** Changes between percentages and amounts, keeping the shares as close as possible. */
export function convertSplit(split: Split, toShare: Paise, mode: Split['mode']): Split {
  if (split.mode === mode) return split;
  if (split.mode === 'percent') return { mode: 'amount', amount: shareOut(toShare, split) };
  const used = sumFunds(split.amount);
  if (toShare <= 0 || used <= 0) return { mode: 'percent', percent: perFund(() => 0) };
  const target = Number((BigInt(used) * BigInt(FULL)) / BigInt(toShare));
  return { mode: 'percent', percent: shareByWeight(target, split.amount) };
}

/** The version in force in a month: the latest one that has started. */
export function planFor(plans: PlanVersion[], month: MonthKey): PlanVersion {
  const started = plans.filter(p => p.from <= month);
  const pool = started.length ? started : plans;
  return pool.reduce((best, p) => (started.length ? p.from > best.from : p.from < best.from) ? p : best);
}

/** Saves a plan from its month on. Earlier months keep the plan they had. */
export const savePlan = (plans: PlanVersion[], next: PlanVersion): PlanVersion[] =>
  [...plans.filter(p => p.from !== next.from), next].sort((a, b) => a.from.localeCompare(b.from));

export interface EmergencyGoal {
  essentialMonth: Paise;
  target: Paise;
  remaining: Paise;
  /** 0 when reached, null when there is no monthly share to get there. */
  monthsToGo: number | null;
  doneBy: MonthKey | null;
}

export function emergencyGoal(
  plan: Pick<PlanVersion, 'fixedCosts' | 'everydayEssentials' | 'targetMonths'>,
  balance: Paise,
  monthlyShare: Paise,
  month: MonthKey
): EmergencyGoal {
  const essentialMonth =
    plan.fixedCosts.filter(c => c.essential).reduce((sum, c) => sum + c.amount, 0) + plan.everydayEssentials;
  const target = essentialMonth * plan.targetMonths;
  const remaining = Math.max(0, target - balance);
  const monthsToGo = remaining === 0 ? 0 : monthlyShare > 0 ? Math.ceil(remaining / monthlyShare) : null;
  return { essentialMonth, target, remaining, monthsToGo, doneBy: monthsToGo === null ? null : addMonths(month, monthsToGo) };
}
