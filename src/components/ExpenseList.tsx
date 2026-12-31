import { FUNDS, PEOPLE } from '../data/funds';
import type { Expense } from '../lib/types';
import { dayName } from '../lib/dates';
import { byDay, total } from '../lib/ledger';
import { formatRupees } from '../lib/money';
import { useStore } from '../store';
import { FundTile } from './Icon';
import SwipeRow from './reactbits/SwipeRow';

/** Expenses by day. Tap a row to edit it, or swipe it left to delete it. */
export function ExpenseList({ expenses, onEdit }: { expenses: Expense[]; onEdit: (e: Expense) => void }) {
  const { today, removeExpense, putExpense, say, baseOf, isUnsaved } = useStore();

  const remove = (e: Expense) => {
    const undo = removeExpense(e.id, baseOf(`expense:${e.id}`));
    say(`Deleted ${formatRupees(e.amount)} from ${FUNDS[e.fund].name}`, () => putExpense(e, undo));
  };

  return (
    <div className="days">
      {byDay(expenses).map(({ date, list }) => (
        <section key={date} aria-label={dayName(date, today)}>
          <h3>
            <span>{dayName(date, today)}</span>
            <span>{formatRupees(total(list))}</span>
          </h3>
          {list.map(e => (
            <SwipeRow
              key={e.id}
              className="row"
              label={e.note || FUNDS[e.fund].name}
              height={68}
              radius={0}
              rowColor="var(--card)"
              textColor="var(--ink)"
              actionColor="#B3261E"
              drawerColor="#B3261E"
              actions={[{ id: 'delete', label: 'Delete' }]}
              onCommit={() => remove(e)}
            >
              <button type="button" className="row-main" onClick={() => onEdit(e)}>
                <FundTile fund={e.fund} />
                <span className="row-text">
                  <span>{e.note || FUNDS[e.fund].name}</span>
                  <small>
                    {isUnsaved(`expense:${e.id}`) && 'Not saved yet. '}
                    {FUNDS[e.fund].name}, paid by {PEOPLE[e.paidBy]}
                  </small>
                </span>
                <span className="row-amount">{formatRupees(e.amount)}</span>
              </button>
            </SwipeRow>
          ))}
        </section>
      ))}
    </div>
  );
}
