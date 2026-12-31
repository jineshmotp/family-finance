import { useMemo } from 'react';
import { FUND_IDS, FUNDS, PEOPLE } from '../data/funds';
import type { FinanceState, FundId, MonthKey, PerFund, StartingMoney } from '../lib/types';
import { START } from '../lib/api';
import { addMonths, monthName, monthRange } from '../lib/dates';
import { fundMonth, leftToSpend, recordsBefore } from '../lib/ledger';
import { formatRupees, parseRupees, toInput } from '../lib/money';
import { emergencyGoal, perFund, planFor, sumFunds } from '../lib/plan';
import { useStore } from '../store';
import type { Base } from '../sync';
import { when } from '../components/SaveStatus';
import { GoalText } from '../components/GoalText';

/** What is typed, kept as text until it is saved. */
export interface StartDraft {
  month: MonthKey;
  values: PerFund<string>;
  /** The fund is already below zero by the amount typed. */
  over: PerFund<boolean>;
  /** The version these edits started from. */
  base?: Base;
}

const toDraft = (s: StartingMoney): StartDraft => ({
  month: s.startMonth,
  values: perFund(id => (s.startBalance[id] ? toInput(Math.abs(s.startBalance[id])) : '')),
  over: perFund(id => s.startBalance[id] < 0)
});

/** Not entered yet: a new household, or an older record that never had any. */
export const needsStart = (s: FinanceState) => !s.startSet && FUND_IDS.every(id => s.startBalance[id] === 0);

const startOf = ({ startMonth, startBalance, startSet }: FinanceState): StartingMoney => ({
  startMonth,
  startBalance,
  ...(startSet && { startSet })
});

/** Saves it, with the way back. */
export function useSaveStart() {
  const { state, putStart, say } = useStore();
  return (next: Omit<StartingMoney, 'startSet'>, base: Base) => {
    const before = startOf(state);
    const undo = putStart({ ...next, startSet: true }, base);
    const sum = sumFunds(next.startBalance);
    say(sum ? `Starting money is ${formatRupees(sum)}` : 'Starting from zero', () => putStart(before, undo));
  };
}

const things = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const months = (from: MonthKey, to: MonthKey) => (from === to ? monthName(from) : `${monthName(from)} to ${monthName(to)}`);

export function Start({ draft, setDraft }: { draft: StartDraft | null; setDraft: (d: StartDraft | null) => void }) {
  const { state, today, month: thisMonth, baseOf, markOf } = useStore();
  const save = useSaveStart();
  const form = draft ?? toDraft(state);
  const mark = markOf(START);

  const { next, bad } = useMemo(() => {
    const bad = new Set<FundId>();
    const startBalance = perFund(id => {
      if (!form.values[id].trim()) return 0;
      const paise = parseRupees(form.values[id]);
      if (paise === null) bad.add(id);
      return paise && form.over[id] ? -paise : (paise ?? 0);
    });
    return { bad, next: { startMonth: form.month, startBalance } };
  }, [form]);

  const lost = recordsBefore(state, next.startMonth);
  const blocked = lost.first !== null;
  const dirty = next.startMonth !== state.startMonth || FUND_IDS.some(id => next.startBalance[id] !== state.startBalance[id]);
  const first = needsStart(state);
  const canSave = (dirty || first) && !blocked && bad.size === 0;

  const change = (part: Partial<StartDraft>) => setDraft({ base: baseOf(START), ...form, ...part });
  const setValue = (id: FundId, text: string) => {
    // A typed minus means the same as the tick. Phone keypads do not have one.
    const minus = /^\s*[-−]/.test(text);
    change({
      values: { ...form.values, [id]: minus ? text.replace(/^\s*[-−]\s*/, '') : text },
      ...(minus && { over: { ...form.over, [id]: true } })
    });
  };

  const now = fundMonth(state, thisMonth);
  const after = fundMonth({ ...state, ...next }, thisMonth);
  const plan = planFor(state.plans, thisMonth);
  const goal = emergencyGoal(plan, after.emergency.balance, after.emergency.share, thisMonth);
  const oldest = [addMonths(thisMonth, -24), state.startMonth].sort()[0];

  return (
    <form
      className="plan start"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        if (!canSave) return;
        save(next, draft?.base ?? baseOf(START));
        setDraft(null);
        window.location.hash = '#/plan';
      }}
    >
      <header className="page-head">
        <h1>Starting money</h1>
        <p>
          The money you already had when this record begins. <a href="#/plan">Back to the plan</a>
        </p>
      </header>

      <div className="plan-in">
        <section aria-labelledby="st-month">
          <h2 id="st-month">Which month does it count from?</h2>
          <div className="field">
            <label htmlFor="st-from">First month</label>
            <select
              id="st-from"
              value={form.month}
              aria-describedby="st-note"
              aria-invalid={blocked || undefined}
              onChange={e => change({ month: e.target.value })}
            >
              {monthRange(oldest, thisMonth)
                .reverse()
                .map(m => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
            </select>
          </div>
          <div id="st-note" role="status">
            {blocked ? (
              <p className="error">
                {[lost.expenses && things(lost.expenses, 'expense'), lost.moves && things(lost.moves, 'move')].filter(Boolean).join(' and ')}{' '}
                {lost.expenses + lost.moves === 1 ? 'is' : 'are'} from before {monthName(next.startMonth)} and would stop counting. Pick{' '}
                {monthName(lost.first!)} or earlier.
              </p>
            ) : next.startMonth > state.startMonth ? (
              <p className="help">
                The shares of {months(state.startMonth, addMonths(next.startMonth, -1))} stop counting. If any of that money is still
                there, include it in the amounts below.
              </p>
            ) : next.startMonth < state.startMonth ? (
              <p className="help">
                The shares of {months(next.startMonth, addMonths(state.startMonth, -1))} are added, using your first plan. Enter what you
                spent in that time too, or the funds will show too much.
              </p>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="st-funds">
          <h2 id="st-funds">What was in each fund?</h2>
          <p className="help">
            Type what was there at the start of {monthName(form.month)}, before that month’s salary was shared out and before
            anything was spent. Leave a fund empty if it had nothing.
          </p>
          <ul className="starts">
            {FUND_IDS.map(id => (
              <li key={id}>
                <label htmlFor={`st-${id}`}>
                  <i className={`dot ${id}`} />
                  {FUNDS[id].name}
                </label>
                <span className="unit rupees">
                  <input
                    id={`st-${id}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    aria-invalid={bad.has(id) || undefined}
                    value={form.values[id]}
                    onChange={e => setValue(id, e.target.value)}
                  />
                </span>
                <label className="tick">
                  <input
                    type="checkbox"
                    aria-label={`${FUNDS[id].name} was overspent`}
                    checked={form.over[id]}
                    onChange={e => change({ over: { ...form.over, [id]: e.target.checked } })}
                  />
                  Overspent
                </label>
              </li>
            ))}
          </ul>
          <p className="help">
            Tick Overspent if a fund was already short by that amount. Its next share pays it back first. Loans do not go here: put
            the monthly payment in Fixed costs.
          </p>
          {mark && (
            <p className="help">
              Last changed by {PEOPLE[mark.by]}, {when(mark.at, today)}
            </p>
          )}
        </section>
      </div>

      <aside className="plan-out" aria-labelledby="st-result">
        <h2 id="st-result">What the funds hold today</h2>
        <table className="compare">
          <thead>
            <tr>
              <td />
              <th scope="col">Now</th>
              <th scope="col">After saving</th>
            </tr>
          </thead>
          <tbody>
            {FUND_IDS.map(id => (
              <tr key={id} data-changes={now[id].balance !== after[id].balance || undefined}>
                <th scope="row">
                  <i className={`dot ${id}`} />
                  {FUNDS[id].name}
                </th>
                <td>{formatRupees(now[id].balance)}</td>
                <td>{blocked ? '' : formatRupees(after[id].balance)}</td>
              </tr>
            ))}
            <tr data-changes={leftToSpend(now) !== leftToSpend(after) || undefined}>
              <th scope="row">Left to spend</th>
              <td>{formatRupees(leftToSpend(now))}</td>
              <td>{blocked ? '' : formatRupees(leftToSpend(after))}</td>
            </tr>
          </tbody>
        </table>
        <p className="goal">Starting money, monthly shares and moves, minus what was spent. Emergency is not part of what is left to spend.</p>
        {!blocked && <GoalText goal={goal} />}
      </aside>

      {(dirty || first) && (
        <div className="save">
          <div role="status">
            {bad.size > 0 && <p className="error">One of the amounts cannot be read. Use numbers only, such as 1250.</p>}
          </div>
          <div className="save-buttons">
            <button type="submit" className="primary" disabled={!canSave}>
              {first && !dirty ? 'Start from zero' : 'Save'}
            </button>
            {dirty && (
              <button type="button" className="secondary" onClick={() => setDraft(null)}>
                Undo changes
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}

/** Shown on Home until someone has entered it, or said there is none. */
export function StartFirst() {
  const { state, baseOf } = useStore();
  const save = useSaveStart();
  if (!needsStart(state)) return null;
  return (
    <section className="ask first" aria-labelledby="first">
      <h2 id="first">Do you already have money set aside?</h2>
      <p>Enter it once, such as an emergency fund you have built up, and the balances are right from the first day.</p>
      <div className="ask-buttons">
        <a className="primary" href="#/start">
          Enter starting money
        </a>
        <button type="button" className="secondary" onClick={() => save(startOf(state), baseOf(START))}>
          Start from zero
        </button>
      </div>
    </section>
  );
}

/** The same figures in short, on the Plan screen. */
export function StartSummary() {
  const { state } = useStore();
  const held = FUND_IDS.filter(id => state.startBalance[id] !== 0);
  return (
    <section aria-labelledby="p-start">
      <h2 id="p-start">Starting money</h2>
      <p className="help">
        {held.length
          ? `At the start of ${monthName(state.startMonth)}: ${held.map(id => `${FUNDS[id].name} ${formatRupees(state.startBalance[id])}`).join(', ')}.`
          : `The funds start from zero in ${monthName(state.startMonth)}. If you already had money set aside, enter it here.`}
      </p>
      <a className="secondary" href="#/start">
        {held.length ? 'Change starting money' : 'Enter starting money'}
      </a>
    </section>
  );
}
