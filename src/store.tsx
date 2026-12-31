import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Expense, FinanceState, Move, PersonId, PlanVersion } from './lib/types';
import { dateKey, monthOf } from './lib/dates';
import { savePlan } from './lib/plan';
import { sampleState } from './data/sample';

const KEY = 'family-finance:v1';
const PERSON_KEY = 'family-finance:preview-person';

function read(today: string): FinanceState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as FinanceState | null;
    if (saved?.plans?.length && Array.isArray(saved.expenses) && Array.isArray(saved.moves)) return saved;
  } catch {
    // Unreadable or blocked storage: start from the sample.
  }
  return sampleState(today);
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Today, kept right if the page stays open past midnight. */
function useToday() {
  const [today, setToday] = useState(() => dateKey(new Date()));
  useEffect(() => {
    const check = () => setToday(dateKey(new Date()));
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

export interface ToastMessage {
  id: number;
  title: string;
  undo?: () => void;
}

function useStoreValue() {
  const today = useToday();
  const [state, setState] = useState(() => read(today));
  const [person, setPersonState] = useState<PersonId>(() => {
    try {
      return localStorage.getItem(PERSON_KEY) === 'keerthi' ? 'keerthi' : 'jinesh';
    } catch {
      return 'jinesh';
    }
  });
  const [saveFailed, setSaveFailed] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const update = useCallback((change: (s: FinanceState) => FinanceState) => setState(change), []);

  useEffect(() => {
    setSaveFailed(!write(KEY, JSON.stringify(state)));
  }, [state]);

  // Keep two open tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      setState(current => (JSON.stringify(current) === e.newValue ? current : read(dateKey(new Date()))));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return useMemo(() => {
    const say = (title: string, undo?: () => void) => setToast({ id: Date.now() + Math.random(), title, undo });
    const removeExpense = (id: string) => update(s => ({ ...s, expenses: s.expenses.filter(e => e.id !== id) }));
    const removeMove = (id: string) => update(s => ({ ...s, moves: s.moves.filter(m => m.id !== id) }));
    const putExpense = (expense: Expense) =>
      update(s => ({
        ...s,
        expenses: s.expenses.some(e => e.id === expense.id)
          ? s.expenses.map(e => (e.id === expense.id ? expense : e))
          : [...s.expenses, expense]
      }));
    return {
      state,
      today,
      month: monthOf(today),
      person,
      saveFailed,
      toast,
      say,
      closeToast: () => setToast(null),
      setPerson: (p: PersonId) => {
        setPersonState(p);
        write(PERSON_KEY, p);
      },
      putExpense,
      removeExpense,
      putMove: (move: Move) => update(s => ({ ...s, moves: [...s.moves.filter(m => m.id !== move.id), move] })),
      removeMove,
      putPlan: (plan: PlanVersion) => update(s => ({ ...s, plans: savePlan(s.plans, plan) })),
      setPlans: (plans: PlanVersion[]) => update(s => ({ ...s, plans })),
      replace: (next: FinanceState) => setState(next)
    };
  }, [state, today, person, saveFailed, toast, update]);
}

type Store = ReturnType<typeof useStoreValue>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  return <StoreContext value={useStoreValue()}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs StoreProvider');
  return store;
}
