import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { FUND_IDS, FUNDS, PEOPLE, PERSON_IDS } from '../data/funds';
import type { Expense, FundId } from '../lib/types';
import { filterExpenses, frequentNotes, fundMonth } from '../lib/ledger';
import { formatRupees, parseRupees, toInput } from '../lib/money';
import { useStore } from '../store';
import { popFund } from './Carrier';
import { Icon } from './Icon';
import { when } from './SaveStatus';

interface Props {
  expense?: Expense;
  onDone?: () => void;
  focusAmount?: boolean;
}

export function ExpenseForm({ expense, onDone, focusAmount }: Props) {
  const { state, today, month, person, putExpense, removeExpense, say, baseOf, markOf } = useStore();
  const id = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState(expense ? toInput(expense.amount) : '');
  const [fund, setFund] = useState<FundId>(
    () => expense?.fund ?? filterExpenses(state.expenses, { paidBy: person })[0]?.fund ?? 'family'
  );
  const [note, setNote] = useState(expense?.note ?? '');
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? person);
  const [date, setDate] = useState(expense?.date ?? today);
  // The version this form was opened on. If the other person changes it meanwhile, saving asks instead of overwriting.
  const [base] = useState(() => (expense ? baseOf(`expense:${expense.id}`) : 0));
  const mark = expense && markOf(`expense:${expense.id}`);
  const [error, setError] = useState<{ field: 'amount' | 'date'; text: string } | null>(null);

  const funds = useMemo(() => fundMonth(state, month), [state, month]);
  const recent = useMemo(() => frequentNotes(state.expenses, 5), [state.expenses]);
  const paise = parseRupees(amount);
  const first = `${state.startMonth}-01`;

  /** What the fund would hold after saving, with the old amount put back when editing. */
  const after = (f: FundId) =>
    funds[f].balance + (expense?.fund === f ? expense.amount : 0) - (f === fund ? (paise ?? 0) : 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!paise) {
      setError({ field: 'amount', text: 'Enter an amount, such as 250 or 250.50' });
      amountRef.current?.focus();
      return;
    }
    if (!date || date > today || date < first) {
      setError({ field: 'date', text: 'Pick a date from the start of this record up to today' });
      return;
    }
    const next: Expense = { id: expense?.id ?? crypto.randomUUID(), amount: paise, fund, note: note.trim(), paidBy, date };
    const undo = putExpense(next, base);
    popFund(fund);
    if (expense) say(`Changed to ${formatRupees(paise)} in ${FUNDS[fund].name}`, () => putExpense(expense, undo));
    else say(`Added ${formatRupees(paise)} to ${FUNDS[fund].name}`, () => removeExpense(next.id, undo));
    setError(null);
    if (onDone) return onDone();
    setAmount('');
    setNote('');
    setDate(today);
    amountRef.current?.focus();
  };

  const remove = () => {
    if (!expense) return;
    const undo = removeExpense(expense.id, base);
    say(`Deleted ${formatRupees(expense.amount)} from ${FUNDS[expense.fund].name}`, () => putExpense(expense, undo));
    onDone?.();
  };

  return (
    <form className="expense-form" onSubmit={submit} noValidate>
      <div className="amount">
        <label htmlFor={`${id}a`}>Amount</label>
        <div className="amount-box">
          <span aria-hidden="true">₹</span>
          <input
            ref={amountRef}
            data-first-field={focusAmount || undefined}
            id={`${id}a`}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="0"
            value={amount}
            onChange={e => {
              setAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={error?.field === 'amount' || undefined}
            aria-describedby={error?.field === 'amount' ? `${id}e` : undefined}
          />
        </div>
      </div>

      {!expense && recent.length > 0 && (
        <div className="recent" role="group" aria-label="Fill in a common expense">
          {recent.map(r => (
            <button
              key={r.note}
              type="button"
              aria-pressed={note === r.note && fund === r.fund}
              onClick={() => {
                setNote(r.note);
                setFund(r.fund);
              }}
            >
              <i className={`dot ${r.fund}`} />
              {r.note}
            </button>
          ))}
        </div>
      )}

      <fieldset className="fund-pick">
        <legend>From which fund?</legend>
        {FUND_IDS.map(f => (
          <label key={f} className={f}>
            <input type="radio" name={`${id}f`} value={f} checked={fund === f} onChange={() => setFund(f)} />
            <Icon name={f} />
            <span className="fund-name">{FUNDS[f].name}</span>
            <span className={after(f) < 0 ? 'fund-left over' : 'fund-left'}>
              {after(f) < 0 ? `Over by ${formatRupees(-after(f))}` : `${formatRupees(after(f))} left`}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="field">
        <label htmlFor={`${id}n`}>Note (optional)</label>
        <input id={`${id}n`} value={note} maxLength={80} autoComplete="off" onChange={e => setNote(e.target.value)} />
      </div>

      <div className="pair">
        <div className="field">
          <label htmlFor={`${id}p`}>Paid by</label>
          <select id={`${id}p`} value={paidBy} onChange={e => setPaidBy(PERSON_IDS.find(p => p === e.target.value)!)}>
            {PERSON_IDS.map(p => (
              <option key={p} value={p}>
                {PEOPLE[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}d`}>Date</label>
          <input
            id={`${id}d`}
            type="date"
            value={date}
            min={first}
            max={today}
            onChange={e => {
              setDate(e.target.value);
              setError(null);
            }}
            aria-invalid={error?.field === 'date' || undefined}
            aria-describedby={error?.field === 'date' ? `${id}e` : undefined}
          />
        </div>
      </div>

      {mark && (
        <p className="help">
          Last changed by {PEOPLE[mark.by]}, {when(mark.at, today)}
        </p>
      )}
      {error && (
        <p className="error" id={`${id}e`} role="alert">
          {error.text}
        </p>
      )}
      <div className="form-end">
        <button type="submit" className="primary">
          {expense ? 'Save changes' : paise ? `Add ${formatRupees(paise)} to ${FUNDS[fund].name}` : `Add to ${FUNDS[fund].name}`}
        </button>
        {expense && (
          <button type="button" className="danger" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
