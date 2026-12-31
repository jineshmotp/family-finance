import { sampleState } from './data/sample';
import { PERSON_IDS } from './data/funds';
import { applyOp, type StateReply } from './lib/api';
import { dateKey } from './lib/dates';
import type { FinanceState, PersonId } from './lib/types';
import { readState } from './lib/validate';
import type { Snapshot, Sync } from './sync';

const STATE = 'family-finance:sample-version';
const PERSON = 'family-finance:sample-version-person';

/** Stands in for sync.ts in the static sample version: invented figures, kept in this browser, sent nowhere. */
export function createLocal() {
  const today = () => dateKey(new Date());
  const listeners = new Set<() => void>();
  let kept = true;

  const read = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
      kept = true;
    } catch {
      kept = false;
    }
  };
  const readKept = (): FinanceState | null => {
    try {
      return readState(JSON.parse(read(STATE) ?? 'null'), today());
    } catch {
      return null; // Nothing kept yet, or not readable.
    }
  };

  const snapshot = (state: FinanceState, me: PersonId): Snapshot => {
    const data: StateReply = { revision: 0, me, signOut: '', state, marks: {} };
    return { phase: { name: 'ready' }, data, state, pending: [], reachable: true, kept };
  };
  let snap = snapshot(readKept() ?? sampleState(today()), PERSON_IDS.find(p => p === read(PERSON)) ?? 'jinesh');
  const show = (state: FinanceState, me: PersonId = snap.data!.me) => {
    snap = snapshot(state, me);
    listeners.forEach(run => run());
  };
  const replace = (state: FinanceState) => {
    write(STATE, JSON.stringify(state));
    show(state);
  };
  const none = () => undefined;
  const never = () => Promise.reject(new Error('Not in the sample version'));

  const sync: Sync = {
    get: () => snap,
    subscribe: run => {
      listeners.add(run);
      return () => listeners.delete(run);
    },
    start: none,
    nudge: none,
    baseOf: () => 0,
    markOf: () => undefined,
    change(op) {
      // Another tab may have changed it since. Unkept changes live only in this page.
      // The same rules as the server's, so what is kept can always be read again.
      replace(readState(applyOp((kept && readKept()) || snap.state!, op), today()));
      return 0;
    },
    useMine: none,
    dropMine: none,
    latest: never,
    restore: never,
    storageChanged(key) {
      if (key === STATE || key === null) show(readKept() ?? sampleState(today()));
    }
  };
  return {
    sync,
    setPerson(me: PersonId) {
      write(PERSON, me);
      show(snap.state!, me);
    },
    /** Returns the way back. */
    reset() {
      const before = snap.state!;
      replace(sampleState(today()));
      return () => replace(before);
    }
  };
}
