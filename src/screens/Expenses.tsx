import { useMemo, useState } from 'react';
import { FUND_IDS, FUNDS, PEOPLE, PERSON_IDS } from '../data/funds';
import type { Expense, FundId, PersonId } from '../lib/types';
import { monthName, monthRange } from '../lib/dates';
import { filterExpenses, spentByMonth, total } from '../lib/ledger';
import { formatRupees } from '../lib/money';
import { useStore } from '../store';
import { FundTile } from '../components/Icon';
import { ExpenseList } from '../components/ExpenseList';
import RubberSegment from '../components/reactbits/RubberSegment';

interface Props {
  fund?: FundId;
  month?: string;
  onEdit: (e: Expense) => void;
}

export function Expenses({ fund: startFund, month: startMonth, onEdit }: Props) {
  const { state, month: thisMonth } = useStore();
  const [picked, setMonth] = useState(startMonth ?? thisMonth);
  // The first month can move later while an earlier one is on screen.
  const month = picked >= state.startMonth ? picked : thisMonth;
  const [fund, setFund] = useState<FundId | undefined>(startFund);
  const [paidBy, setPaidBy] = useState<PersonId | undefined>();
  const [text, setText] = useState('');

  const inMonth = month === 'all' ? undefined : month;
  // Each fund chip shows its total under the other filters.
  const anyFund = useMemo(
    () => filterExpenses(state.expenses, { month: inMonth, paidBy, text }),
    [state.expenses, inMonth, paidBy, text]
  );
  const shown = fund ? anyFund.filter(e => e.fund === fund) : anyFund;
  const months = spentByMonth(state.expenses, monthRange(state.startMonth, thisMonth).slice(-6), { fund, paidBy, text });
  const most = Math.max(1, ...months.map(m => m.spent));
  const filtered = Boolean(fund || paidBy || text.trim());

  return (
    <div className="expenses">
      <div>
        <header className="page-head">
          <h1>Expenses</h1>
          <p aria-live="polite">
            <b>{formatRupees(total(shown))}</b> in {shown.length} {shown.length === 1 ? 'expense' : 'expenses'}
          </p>
        </header>

        <div className="filters">
          <div className="field">
            <label htmlFor="f-month">Month</label>
            <select id="f-month" value={month} onChange={e => setMonth(e.target.value)}>
              {monthRange(state.startMonth, thisMonth)
                .reverse()
                .map(m => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              <option value="all">All months</option>
            </select>
         </div>
        <div className="field">
          <label htmlFor="f-text">Search notes</label>
          <input id="f-text" type="search" value={text} onChange={e => setText(e.target.value)} placeholder="Groceries" />
        </div>
        <div className="field">
          <span className="label" id="f-paid">
            Paid by
          </span>
          <RubberSegment
            aria-label="Paid by"
            items={[{ value: 'all', label: 'Both' }, ...PERSON_IDS.map(id => ({ value: id, label: PEOPLE[id] }))]}
            value={paidBy ?? 'all'}
            onChange={v => setPaidBy(PERSON_IDS.find(id => id === v))}
            trackColor="var(--track)"
            thumbColor="var(--strong)"
            textColor="var(--ink)"
            activeTextColor="var(--on-strong)"
            size="lg"
            squash={0}
            radius={22}
          />
        </div>
      </div>

      <div className="chips" role="group" aria-label="Fund">
        {FUND_IDS.map(id => (
          <button key={id} type="button" aria-pressed={fund === id} onClick={() => setFund(fund === id ? undefined : id)}>
            <FundTile fund={id} />
            <span>{FUNDS[id].name}</span>
            <b>{formatRupees(total(anyFund.filter(e => e.fund === id)))}</b>
          </button>
        ))}
      </div>

      {shown.length ? (
        <ExpenseList expenses={shown} onEdit={onEdit} />
      ) : (
        <div className="empty">
          <p>{filtered ? 'No expense matches these filters.' : 'No expenses here yet. Use Add to enter one.'}</p>
          {filtered && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setFund(undefined);
                setPaidBy(undefined);
                setText('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
     </div>

      <section className="months" aria-labelledby="months">
        <h2 id="months">Month by month</h2>
        <ul>
          {months.map(m => (
            <li key={m.month}>
              <button type="button" aria-pressed={month === m.month} onClick={() => setMonth(m.month)}>
                <span>{monthName(m.month)}</span>
                <b>{formatRupees(m.spent)}</b>
                <i className={fund} style={{ width: `${(m.spent / most) * 100}%` }} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
