import { FUNDS, FUND_IDS, PEOPLE } from '../data/funds';
import type { Op } from '../lib/api';
import { dayName, monthName } from '../lib/dates';
import { formatRupees, toInput } from '../lib/money';
import { useStore } from '../store';
import type { Pending } from '../sync';

const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`;

/** One line that always says whether everything is saved. */
export function SaveStatus() {
  const { pending, reachable, notice } = useStore();
  const asks = pending.filter(p => p.status !== 'waiting').length;
  const waits = pending.length - asks;
  const text = asks
    ? `${changes(asks)} not saved. Your answer is needed.`
    : !reachable
      ? waits
        ? `No connection. ${changes(waits)} not saved yet, kept on this device.`
        : 'No connection. Trying again.'
      : waits
        ? 'Saving…'
        : 'All changes saved.';
  return (
    <p className="strip" role="status" data-alert={asks > 0 || !reachable || undefined}>
      {notice && <span>{notice} </span>}
      <span className="save-state">{text}</span>{' '}
      {asks > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => {
            const ask = document.querySelector<HTMLElement>('.ask');
            ask?.scrollIntoView({ block: 'center' });
            ask?.querySelector('button')?.focus({ preventScroll: true });
          }}
        >
          Show it
        </button>
      )}
    </p>
  );
}

/** "14:05 today", or with the date. */
export function when(at: string, today: string): string {
  const d = new Date(at);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return day === today ? `today at ${time}` : `${dayName(day, today)} at ${time}`;
}

type Value = Extract<Op, { value: unknown }>['value'];
function describe(value: Value, today: string): string {
  if ('salaries' in value) {
    const { split } = value;
    const parts = FUND_IDS.map(id =>
      split.mode === 'percent' ? `${FUNDS[id].name} ${toInput(split.percent[id])}%` : `${FUNDS[id].name} ${formatRupees(split.amount[id])}`
    );
    const fixed = value.fixedCosts.reduce((sum, c) => sum + c.amount, 0);
    return `salaries ${formatRupees(value.salaries.jinesh)} and ${formatRupees(value.salaries.keerthi)}; ${value.fixedCosts.length} fixed costs, ${formatRupees(fixed)}; ${parts.join(', ')}; essentials ${formatRupees(value.everydayEssentials)} for ${value.targetMonths} months`;
  }
  if ('startBalance' in value) {
    const held = FUND_IDS.map(id => `${FUNDS[id].name} ${formatRupees(value.startBalance[id])}`).join(', ');
    return `from ${monthName(value.startMonth)}: ${held}`;
  }
  if ('to' in value) return `${formatRupees(value.amount)} from ${FUNDS[value.from].name} to ${FUNDS[value.to].name}`;
  return `${formatRupees(value.amount)} from ${FUNDS[value.fund].name}${value.note ? `, ${value.note}` : ''}, paid by ${PEOPLE[value.paidBy]}, ${dayName(value.date, today)}`;
}

const subject = (op: Op) =>
  op.kind === 'start.put' ? 'The starting money' : op.kind.startsWith('plan') ? `The saving plan for ${monthName('value' in op ? (op.value as { from: string }).from : (op as { from: string }).from)}` : op.kind.startsWith('move') ? 'A move between funds' : 'An expense';

/** Changes the server would not take. Nothing here goes away until the person picks. */
export function NeedsAnswer() {
  const { pending } = useStore();
  const asks = pending.filter(p => p.status !== 'waiting');
  return asks.map(p => <Ask key={p.id} p={p} />);
}

function Ask({ p }: { p: Pending }) {
  const { today, sync } = useStore();
  const mine = 'value' in p.op ? describe(p.op.value, today) : 'deleted';
  if (p.status === 'refused') {
    return (
      <section className="ask" role="alert">
        <h2>{subject(p.op)} was not saved</h2>
        <p>The server said: {p.reason}.</p>
        <p>
          <b>Yours:</b> {mine}
        </p>
        <div className="ask-buttons">
          <button type="button" className="primary" onClick={() => sync.useMine(p.id)}>
            Try again
          </button>
          <button type="button" className="secondary" onClick={() => sync.dropMine(p.id)}>
            Discard mine
          </button>
        </div>
      </section>
    );
  }
  const theirs = p.current;
  const who = theirs ? PEOPLE[theirs.mark.by] : '';
  return (
    <section className="ask" role="alert">
      <h2>{subject(p.op)} was changed in two places</h2>
      <p>
        <b>Saved now:</b>{' '}
        {!theirs
          ? 'it is no longer in the record, because a backup was put back'
          : `${theirs.mark.deleted ? 'deleted' : describe(theirs.value, today)} (${who}, ${when(theirs.mark.at, today)})`}
      </p>
      <p>
        <b>Yours, not saved:</b> {mine}
      </p>
      <div className="ask-buttons">
        <button type="button" className="secondary" onClick={() => sync.dropMine(p.id)}>
          Keep what is saved
        </button>
        <button type="button" className="secondary" onClick={() => sync.useMine(p.id)}>
          Use mine
        </button>
      </div>
    </section>
  );
}
