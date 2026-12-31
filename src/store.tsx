import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Expense, Move, MonthKey, PlanVersion, StartingMoney } from './lib/types';
import { dateKey, monthOf } from './lib/dates';
import { itemKey, type Op, type StateReply } from './lib/api';
import { Invalid } from './lib/validate';
import { createLocal } from './local';
import { createSync, type Base, type Snapshot, type Sync } from './sync';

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

/** Only in the static sample version. Null in the real site. */
export const sample = __SAMPLE_SITE__ ? createLocal() : null;

const sync: Sync = __SAMPLE_SITE__ ? sample!.sync : createSync({
  fetch: (...args) => fetch(...args),
  storage: localStorage,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  visible: () => document.visibilityState === 'visible'
});

/** Loads the shared record and keeps it in step. Null values until it has loaded. */
export function useSync(): Snapshot & { sync: Sync } {
  const snap = useSyncExternalStore(sync.subscribe, sync.get);
  useEffect(() => {
    sync.start();
    const nudge = () => document.visibilityState === 'visible' && sync.nudge();
    const onStorage = (e: StorageEvent) => sync.storageChanged(e.key);
    window.addEventListener('online', nudge);
    document.addEventListener('visibilitychange', nudge);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', nudge);
      document.removeEventListener('visibilitychange', nudge);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return { ...snap, sync };
}

function useStoreValue(snap: Snapshot, data: StateReply) {
  const today = useToday();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const { pending, reachable, kept } = snap;
  const state = snap.state!;

  return useMemo(() => {
    const say = (title: string, undo?: () => void) => setToast({ id: Date.now() + Math.random(), title, undo });
    const change = (op: Op, base: Base): Base => {
      try {
        return sync.change(op, base);
      } catch (e) {
        // Only the static sample version checks here; the real site hears it from the server.
        if (!(e instanceof Invalid)) throw e;
        say(`Not done. ${e.message}.`);
        return base;
      }
    };
    const unsaved = new Set(pending.filter(p => p.status === 'waiting').map(p => itemKey(p.op)));
    return {
      state,
      today,
      month: monthOf(today),
      person: data.me,
      signOut: data.signOut,
      notice: data.notice,
      pending,
      reachable,
      kept,
      toast,
      say,
      /** Only the message that asks: another may have taken its place. */
      closeToast: (id: number) => setToast(t => (t?.id === id ? null : t)),
      /** True while a change to this item has not reached the server. */
      isUnsaved: (key: string) => unsaved.has(key),
      markOf: sync.markOf,
      /** The version on screen now. Take it when a form opens, and pass it back when saving. */
      baseOf: sync.baseOf,
      // Each of these returns the base for undoing it.
      putExpense: (value: Expense, base: Base) => change({ kind: 'expense.put', value }, base),
      removeExpense: (id: string, base: Base) => change({ kind: 'expense.delete', id }, base),
      putMove: (value: Move, base: Base) => change({ kind: 'move.put', value }, base),
      removeMove: (id: string, base: Base) => change({ kind: 'move.delete', id }, base),
      putPlan: (value: PlanVersion, base: Base) => change({ kind: 'plan.put', value }, base),
      removePlan: (from: MonthKey, base: Base) => change({ kind: 'plan.delete', from }, base),
      putStart: (value: StartingMoney, base: Base) => change({ kind: 'start.put', value }, base),
      sync
    };
  }, [state, today, data.me, data.signOut, data.notice, pending, reachable, kept, toast]);
}

type Store = ReturnType<typeof useStoreValue>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ snap, data, children }: { snap: Snapshot; data: StateReply; children: ReactNode }) {
  return <StoreContext value={useStoreValue(snap, data)}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs StoreProvider');
  return store;
}
