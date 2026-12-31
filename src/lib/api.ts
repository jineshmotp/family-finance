import type { Expense, FinanceState, Move, MonthKey, PersonId, PlanVersion, StartingMoney } from './types';

/** Shared by the site and the data service. */
export type Op =
  | { kind: 'expense.put'; value: Expense }
  | { kind: 'expense.delete'; id: string }
  | { kind: 'move.put'; value: Move }
  | { kind: 'move.delete'; id: string }
  | { kind: 'plan.put'; value: PlanVersion }
  | { kind: 'plan.delete'; from: MonthKey }
  | { kind: 'start.put'; value: StartingMoney };

/** Who last changed something, when, and at which revision. */
export interface Mark {
  version: number;
  by: PersonId;
  at: string;
  deleted?: boolean;
}

export interface StateReply {
  revision: number;
  me: PersonId;
  signOut: string;
  /** Set only by the test version. */
  notice?: string;
  state: FinanceState;
  marks: Record<string, Mark>;
}
export type PollReply = StateReply | { revision: number; me: PersonId; unchanged: true };

export interface ChangeReply {
  /** The household revision after this change. */
  revision: number;
  mark: Mark;
}

/** What the other person's version looks like when two changes meet. Null: it is no longer there. */
export type Current = { value: Expense | Move | PlanVersion | StartingMoney; mark: Mark } | null;

export type Problem = 'signed_out' | 'not_allowed' | 'not_set_up' | 'conflict' | 'refused' | 'other_person' | 'failed';
export interface ErrorReply {
  error: Problem;
  message: string;
  signIn?: string;
  current?: Current;
}

/** There is only one, unlike expenses, moves and plans. */
export const START = 'start:1';

export const itemKey = (op: Op): string => {
  switch (op.kind) {
    case 'expense.put':
      return `expense:${op.value.id}`;
    case 'expense.delete':
      return `expense:${op.id}`;
    case 'move.put':
      return `move:${op.value.id}`;
    case 'move.delete':
      return `move:${op.id}`;
    case 'plan.put':
      return `plan:${op.value.from}`;
    case 'plan.delete':
      return `plan:${op.from}`;
    case 'start.put':
      return START;
  }
};

const put = <T>(list: T[], value: T, same: (item: T) => boolean): T[] =>
  list.some(same) ? list.map(item => (same(item) ? value : item)) : [...list, value];

export function applyOp(s: FinanceState, op: Op): FinanceState {
  switch (op.kind) {
    case 'expense.put':
      return { ...s, expenses: put(s.expenses, op.value, e => e.id === op.value.id) };
    case 'expense.delete':
      return { ...s, expenses: s.expenses.filter(e => e.id !== op.id) };
    case 'move.put':
      return { ...s, moves: put(s.moves, op.value, m => m.id === op.value.id) };
    case 'move.delete':
      return { ...s, moves: s.moves.filter(m => m.id !== op.id) };
    case 'plan.put':
      return {
        ...s,
        plans: put(s.plans, op.value, p => p.from === op.value.from).sort((a, b) => a.from.localeCompare(b.from))
      };
    case 'plan.delete':
      return { ...s, plans: s.plans.filter(p => p.from !== op.from) };
    case 'start.put': {
      const { startSet: _, ...rest } = s;
      return { ...rest, ...op.value };
    }
  }
}
