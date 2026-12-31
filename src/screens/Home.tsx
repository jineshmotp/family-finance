import { useMemo, useState } from 'react';
import { FUND_IDS, FUNDS, PEOPLE, PERSON_IDS } from '../data/funds';
import type { Expense, FundId } from '../lib/types';
import { daysLeft, monthOnly } from '../lib/dates';
import { filterExpenses, fundMonth, leftToSpend, perDay, total } from '../lib/ledger';
import { emergencyGoal, planFor } from '../lib/plan';
import { formatRupees, parseRupees, toInput } from '../lib/money';
import { useStore } from '../store';
import { Carrier } from '../components/Carrier';
import { Dialog } from '../components/Dialog';
import { ExpenseForm } from '../components/ExpenseForm';
import { ExpenseList } from '../components/ExpenseList';
import { StartFirst } from './Start';
import Counter from '../components/reactbits/Counter';

export function Home({ onEdit }: { onEdit: (e: Expense) => void }) {
  const { state, today, month: thisMonth, person, removeMove, putMove, say, baseOf } = useStore();
  const [picked, setPicked] = useState<string | null>(null);
  const [covering, setCovering] = useState<FundId | null>(null);
  // The first month can move later while an earlier one is on screen.
  const month = picked && picked >= state.startMonth ? picked : thisMonth;
  const now = month === thisMonth;

  const funds = useMemo(() => fundMonth(state, month), [state, month]);
  const left = leftToSpend(funds);
  const plan = planFor(state.plans, month);
  const goal = emergencyGoal(plan, funds.emergency.balance, funds.emergency.share, month);
  const expenses = useMemo(() => filterExpenses(state.expenses, { month }), [state.expenses, month]);
  const days = daysLeft(today);
  const daily = perDay(left, days);
  const moves = state.moves.filter(m => m.month === month);

  return (
    <>
    <StartFirst />
    <div className="home">
      <Carrier
        funds={funds}
        target={goal.target}
        month={month}
        firstMonth={state.startMonth}
        lastMonth={thisMonth}
        onMonth={m => setPicked(m === thisMonth ? null : m)}
        onCover={now ? setCovering : undefined}
      >
        <section className="headline" aria-labelledby="left">
          <h1 id="left">
            <span className="headline-label">
              {left < 0 ? 'Overspent by' : now ? `${PEOPLE[person]}, together you have` : `At the end of ${monthOnly(month)} you had`}
            </span>
            <Counter
              className="big"
              value={Math.abs(left) / 100}
              locale="en-IN"
              decimals={left % 100 === 0 ? 0 : 2}
              prefix="₹"
              fontSize={`min(6rem, calc(100cqi / ${(formatRupees(Math.abs(left)).length * 0.55).toFixed(2)}))`}
              fontWeight={800}
              duration={0.45}
              stagger={0.02}
              bounce={0}
              intro={false}
              motionBlur={false}
              fade={0.1}
            />
          </h1>
          <p>
            {left < 0
              ? 'Next month’s shares will pay this back first.'
              : now
                ? `left to spend. ${
                    days === 1 ? 'Today is the last day of the month.' : `That is ${formatRupees(daily)} a day for ${days} days.`
                  }`
                : 'left to spend. It carried into the next month.'}{' '}
            Emergency money is not counted.
          </p>
        </section>
      </Carrier>

      <section className="quick" aria-labelledby="quick">
        <h2 id="quick">Add expense</h2>
        <ExpenseForm key={person} />
      </section>

      <div className="side">
        {moves.length > 0 && (
          <section className="moves" aria-labelledby="moves">
            <h2 id="moves">Moved between funds</h2>
            <ul>
              {moves.map(m => (
                <li key={m.id}>
                  <span>
                    {formatRupees(m.amount)} from {FUNDS[m.from].name} to {FUNDS[m.to].name}
                  </span>
                  {now && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        const undo = removeMove(m.id, baseOf(`move:${m.id}`));
                        say('Money moved back', () => putMove(m, undo));
                      }}
                    >
                      Move back
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="latest">
          <header className="section-head">
            <h2 id="latest">{now ? 'Latest expenses' : `${monthOnly(month)} expenses`}</h2>
            <a href={`#/expenses?month=${month}`}>See all {expenses.length}</a>
          </header>
          {expenses.length ? (
            <>
              <p className="paid">
                {PERSON_IDS.map(p => (
                  <span key={p}>
                    {PEOPLE[p]} paid <b>{formatRupees(total(expenses.filter(e => e.paidBy === p)))}</b>
                  </span>
                ))}
              </p>
              <ExpenseList expenses={expenses.slice(0, 5)} onEdit={onEdit} />
            </>
          ) : (
            <p className="empty">Nothing spent in {monthOnly(month)} yet. Add the first expense and it will show here.</p>
          )}
        </section>
      </div>

      {covering && <CoverDialog fund={covering} onClose={() => setCovering(null)} />}
    </div>
    </>
  );
}

function CoverDialog({ fund, onClose }: { fund: FundId; onClose: () => void }) {
  const { state, month, putMove, removeMove, say } = useStore();
  const funds = fundMonth(state, month);
  const sources = FUND_IDS.filter(id => id !== fund && funds[id].balance > 0);
  const best = [...sources].sort(
    (a, b) => Number(a === 'emergency') - Number(b === 'emergency') || funds[b].balance - funds[a].balance
  )[0];
  const [from, setFrom] = useState<FundId | undefined>(best);
  const [text, setText] = useState(toInput(Math.max(0, -funds[fund].balance)));
  const amount = parseRupees(text);
  const tooMuch = from && amount !== null && amount > funds[from].balance;

  if (!from) {
    return (
      <Dialog title={`Cover ${FUNDS[fund].name}`} onClose={onClose}>
        <p>No other fund has money to move. Next month’s share will pay this back first.</p>
      </Dialog>
    );
  }
  return (
    <Dialog title={`Cover ${FUNDS[fund].name}`} onClose={onClose}>
      <form
        className="expense-form"
        onSubmit={e => {
          e.preventDefault();
          if (!amount || tooMuch) return;
          const move = { id: crypto.randomUUID(), amount, from, to: fund, month };
          const undo = putMove(move, 0);
          say(`Moved ${formatRupees(amount)} to ${FUNDS[fund].name}`, () => removeMove(move.id, undo));
          onClose();
        }}
      >
        <p>
          {FUNDS[fund].name} is over by {formatRupees(-funds[fund].balance)}. Move money into it from another fund.
        </p>
        <div className="field">
          <label htmlFor="cover-from">Take it from</label>
          <select id="cover-from" value={from} onChange={e => setFrom(sources.find(s => s === e.target.value))}>
            {sources.map(id => (
              <option key={id} value={id}>
                {FUNDS[id].name} ({formatRupees(funds[id].balance)})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cover-amount">Amount in rupees</label>
          <input id="cover-amount" inputMode="decimal" autoComplete="off" value={text} onChange={e => setText(e.target.value)} />
        </div>
        {tooMuch && (
          <p className="error" role="alert">
            {FUNDS[from].name} has {formatRupees(funds[from].balance)}. Move that much or less.
          </p>
        )}
        <button type="submit" className="primary" disabled={!amount || tooMuch}>
          Move {amount ? formatRupees(amount) : 'money'}
        </button>
      </form>
    </Dialog>
  );
}
