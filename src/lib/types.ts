export type FundId = 'emergency' | 'entertainment' | 'family' | 'other';
export type PersonId = 'jinesh' | 'keerthi';

/** Whole paise. Never a decimal. */
export type Paise = number;
/** Hundredths of a percent: 30% is 3000. */
export type BasisPoints = number;
/** "2026-12" */
export type MonthKey = string;
/** "2026-12-31" */
export type DateKey = string;

export type PerFund<T> = Record<FundId, T>;

export interface Expense {
  id: string;
  amount: Paise;
  fund: FundId;
  note: string;
  paidBy: PersonId;
  date: DateKey;
}

export interface FixedCost {
  id: string;
  name: string;
  amount: Paise;
  essential: boolean;
}

export type Split =
  | { mode: 'percent'; percent: PerFund<BasisPoints> }
  | { mode: 'amount'; amount: PerFund<Paise> };

/** Applies from `from` until a later version takes over. */
export interface PlanVersion {
  from: MonthKey;
  salaries: Record<PersonId, Paise>;
  fixedCosts: FixedCost[];
  split: Split;
  everydayEssentials: Paise;
  targetMonths: number;
}

export interface Move {
  id: string;
  amount: Paise;
  from: FundId;
  to: FundId;
  month: MonthKey;
}

export interface FinanceState {
  startMonth: MonthKey;
  startBalance: PerFund<Paise>;
  plans: PlanVersion[];
  expenses: Expense[];
  moves: Move[];
}
