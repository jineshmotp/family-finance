import { applyOp, itemKey, type ChangeReply, type Current, type ErrorReply, type Mark, type Op, type PollReply, type StateReply } from './lib/api';
import type { FinanceState, PersonId } from './lib/types';

/** The version a change was made on: a known one, or "whatever my own earlier change became". */
export type Base = number | { after: string };

export interface Pending {
  id: string;
  person: PersonId;
  /** Order in which changes were made. */
  order: number;
  base: Base;
  op: Op;
  status: 'waiting' | 'conflict' | 'refused';
  current?: Current;
  reason?: string;
}

export type Phase =
  | { name: 'loading' }
  | { name: 'ready' }
  /** Nothing has loaded yet, and the service cannot be reached. */
  | { name: 'unreachable' }
  | { name: 'signed_out'; signIn: string }
  | { name: 'not_allowed'; signIn: string }
  | { name: 'not_set_up' };

export interface Snapshot {
  phase: Phase;
  data: StateReply | null;
  /** What the server has, with this person's waiting changes on top. */
  state: FinanceState | null;
  pending: Pending[];
  reachable: boolean;
  /** False when this browser refuses to keep waiting changes. */
  kept: boolean;
}

interface Tools {
  fetch: typeof fetch;
  storage: Storage;
  now: () => number;
  newId: () => string;
  visible: () => boolean;
}

const PREFIX = 'family-finance:waiting:';
const POLL_MS = 4000;
const TIMEOUT_MS = 12_000;

class Unreachable extends Error {}
class Stopped extends Error {}

export function createSync(tools: Tools) {
  const { storage, now, newId } = tools;
  let snap: Snapshot = { phase: { name: 'loading' }, data: null, state: null, pending: [], reachable: true, kept: true };
  const listeners = new Set<() => void>();
  /** What each of this page's own changes became, for forms still open on them. */
  const became = new Map<string, number>();
  let running = false;
  let again = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastOrder = 0;

  const set = (part: Partial<Snapshot>) => {
    const next = { ...snap, ...part };
    if (part.data !== undefined || part.pending !== undefined) {
      next.state = next.data && next.pending.filter(p => p.status === 'waiting').reduce((s, p) => applyOp(s, p.op), next.data.state);
    }
    snap = next;
    listeners.forEach(run => run());
  };

  // Each waiting change has its own entry, so two tabs cannot overwrite each other's list.
  const keep = (p: Pending) => {
    try {
      storage.setItem(PREFIX + p.id, JSON.stringify(p));
    } catch {
      set({ kept: false });
    }
  };
  const forget = (id: string) => {
    try {
      storage.removeItem(PREFIX + id);
    } catch {
      // Sending it again later is harmless: the server knows its id.
    }
  };
  const readKept = (person: PersonId): Pending[] => {
    const found: Pending[] = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)!;
        if (!key.startsWith(PREFIX)) continue;
        try {
          const p = JSON.parse(storage.getItem(key)!) as Pending;
          if (p.person === person && p.op) found.push(p);
        } catch {
          // Not one of ours.
        }
      }
    } catch {
      set({ kept: false });
    }
    return found.sort((a, b) => a.order - b.order);
  };
  const setPending = (pending: Pending[]) => {
    for (const p of pending) if (!snap.pending.includes(p)) keep(p);
    for (const p of snap.pending) if (!pending.some(q => q.id === p.id)) forget(p.id);
    set({ pending });
  };

  async function call<T>(path: string, body?: unknown): Promise<{ status: number; body: T | ErrorReply }> {
    let response: Response;
    try {
      response = await tools.fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        // An expired sign-in answers with a redirect to another site. Seen, not followed.
        redirect: 'manual',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers:
          body === undefined
            ? { 'X-Requested-With': 'XMLHttpRequest' }
            : {
                'Content-Type': 'application/json',
                'X-Family-Finance': '1',
                'X-Requested-With': 'XMLHttpRequest',
                'X-Person': snap.data?.me ?? ''
              },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new Unreachable();
    }
    if (response.type === 'opaqueredirect') return stop({ name: 'signed_out', signIn: '/' });
    let reply: T | ErrorReply;
    try {
      reply = await response.json();
    } catch {
      if (response.status === 401 || response.status === 403) return stop({ name: 'signed_out', signIn: '/' });
      throw new Unreachable();
    }
    if (!response.ok) {
      const e = reply as ErrorReply;
      if (e.error === 'signed_out') return stop({ name: 'signed_out', signIn: e.signIn ?? '/' });
      if (e.error === 'not_allowed') return stop({ name: 'not_allowed', signIn: e.signIn ?? '/' });
      if (e.error === 'not_set_up') return stop({ name: 'not_set_up' });
      if (response.status >= 500 || response.status === 429) throw new Unreachable();
    }
    return { status: response.status, body: reply };
  }
  function stop(phase: Phase): never {
    set({ phase });
    throw new Stopped();
  }

  const settle = (b: Base): number => (typeof b === 'number' ? b : (became.get(b.after) ?? -1));

  /** The next change to send. One item's changes go in order, and wait behind one that needs an answer. */
  function next(): Pending | undefined {
    const held = new Set<string>();
    for (const p of snap.pending) {
      const key = itemKey(p.op);
      if (p.status === 'waiting' && !held.has(key)) return p;
      held.add(key);
    }
  }

  async function send(p: Pending) {
    const { status, body } = await call<ChangeReply>('/api/change', { id: p.id, base: settle(p.base), op: p.op });
    if (status === 200) {
      const { revision, mark } = body as ChangeReply;
      became.set(p.id, mark.version);
      const data = snap.data!;
      const key = itemKey(p.op);
      const rest = snap.pending
        .filter(q => q.id !== p.id)
        .map(q => (typeof q.base === 'object' && q.base.after === p.id ? { ...q, base: mark.version } : q));
      // First what the server now has, then drop the waiting change: never a moment without it.
      snap = {
        ...snap,
        data: {
          ...data,
          // A bigger jump means the other person changed something too, so the next poll must ask for everything.
          revision: revision === data.revision + 1 ? revision : data.revision,
          state: applyOp(data.state, p.op),
          marks: { ...data.marks, [key]: mark }
        }
      };
      setPending(rest);
      return;
    }
    const e = body as ErrorReply;
    if (e.error === 'other_person') return stop({ name: 'signed_out', signIn: '/' });
    const current = e.current ?? null;
    // Both deleted it: nothing to decide.
    if (e.error === 'conflict' && p.op.kind.endsWith('.delete') && (!current || current.mark.deleted)) {
      if (current) became.set(p.id, current.mark.version);
      return setPending(snap.pending.filter(q => q.id !== p.id));
    }
    setPending(
      snap.pending.map(q =>
        q.id !== p.id ? q : e.error === 'conflict' ? { ...q, status: 'conflict' as const, current } : { ...q, status: 'refused' as const, reason: e.message }
      )
    );
  }

  async function poll() {
    const since = snap.data ? `?since=${snap.data.revision}` : '';
    const { body } = await call<PollReply>(`/api/state${since}`);
    const reply = body as PollReply;
    if (snap.data && reply.me !== snap.data.me) return stop({ name: 'signed_out', signIn: '/' });
    if ('unchanged' in reply) return;
    if (!('state' in reply)) throw new Unreachable();
    if (snap.data) return set({ data: reply });
    const pending = [...readKept(reply.me), ...snap.pending];
    lastOrder = Math.max(lastOrder, ...pending.map(p => p.order));
    set({ data: reply, pending });
  }

  /** One thing at a time: load, send what waits, then look for the other person's changes. */
  async function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    clearTimeout(timer);
    try {
      do {
        again = false;
        if (!snap.data) await poll();
        for (let p = next(); p; p = next()) await send(p);
        await poll();
      } while (again || next());
      failures = 0;
      if (!snap.reachable || snap.phase.name !== 'ready') set({ reachable: true, phase: { name: 'ready' } });
    } catch (e) {
      if (e instanceof Unreachable) {
        failures += 1;
        set({ reachable: false, phase: snap.data ? { name: 'ready' } : { name: 'unreachable' } });
      } else if (!(e instanceof Stopped)) throw e;
    } finally {
      running = false;
      // Signed out and similar wait for the person; everything else keeps trying.
      const waits = ['signed_out', 'not_allowed', 'not_set_up'].includes(snap.phase.name);
      if (!waits) timer = setTimeout(tick, failures ? Math.min(30_000, 1000 * 2 ** failures) : POLL_MS);
    }
  }
  const tick = () => {
    if (tools.visible() || next()) void run();
    else timer = setTimeout(tick, POLL_MS);
  };

  const baseOf = (key: string): Base => {
    const own = snap.pending.filter(p => itemKey(p.op) === key).at(-1);
    return own ? { after: own.id } : (snap.data?.marks[key]?.version ?? 0);
  };

  return {
    get: () => snap,
    subscribe: (run: () => void) => {
      listeners.add(run);
      return () => listeners.delete(run);
    },
    start: () => void run(),
    /** Try now: back online, or the person came back to the page. */
    nudge: () => void run(),
    baseOf,
    markOf: (key: string): Mark | undefined => snap.data?.marks[key],
    /** Shows the change at once and sends it. Returns the base for undoing it. */
    change(op: Op, base: Base): Base {
      const id = newId();
      // Made against a change of ours that has already gone through.
      const known = typeof base === 'object' && became.has(base.after) ? became.get(base.after)! : base;
      lastOrder = Math.max(lastOrder + 1, now());
      setPending([...snap.pending, { id, person: snap.data!.me, order: lastOrder, base: known, op, status: 'waiting' }]);
      void run();
      return { after: id };
    },
    /** Puts this person's version over the other one, knowingly. Also "try again" for a refused change. */
    useMine(id: string) {
      const p = snap.pending.find(q => q.id === id);
      if (!p) return;
      const fresh: Pending = {
        ...p,
        id: newId(),
        status: 'waiting',
        base: p.status === 'conflict' ? (p.current?.mark.version ?? 0) : p.base,
        current: undefined,
        reason: undefined
      };
      setPending(
        snap.pending.map(q => (q.id === id ? fresh : typeof q.base === 'object' && q.base.after === id ? { ...q, base: { after: fresh.id } } : q))
      );
      void run();
    },
    /** Lets go of this change and any made on top of it. */
    dropMine(id: string) {
      const p = snap.pending.find(q => q.id === id);
      if (!p) return;
      const key = itemKey(p.op);
      setPending(snap.pending.filter(q => itemKey(q.op) !== key));
      void run();
    },
    /** Fresh figures straight from the server, for a backup or before a restore. */
    async latest(): Promise<StateReply> {
      const { body } = await call<PollReply>('/api/state');
      if (!('state' in body)) throw new Unreachable();
      return body;
    },
    async restore(id: string, revision: number, state: FinanceState): Promise<'done' | 'changed' | string> {
      const { status, body } = await call<{ ok: true }>('/api/restore', { id, revision, state });
      if (status === 200) {
        void run();
        return 'done';
      }
      const e = body as ErrorReply;
      return e.error === 'conflict' ? 'changed' : e.message;
    },
    /** Another tab sent or dropped something. */
    storageChanged(key: string | null) {
      if (!key?.startsWith(PREFIX) || !snap.data) return;
      const id = key.slice(PREFIX.length);
      if (snap.pending.some(p => p.id === id) && !storage.getItem(key)) {
        set({ pending: snap.pending.filter(p => p.id !== id) });
        void run();
      }
    }
  };
}
export type Sync = ReturnType<typeof createSync>;
