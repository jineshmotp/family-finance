import { useRef, useState } from 'react';
import type { StateReply } from '../lib/api';
import { monthName, monthOf } from '../lib/dates';
import { download, readBackup, toBackup, toSpreadsheet } from '../lib/export';
import { fundMonth, leftToSpend, total } from '../lib/ledger';
import { formatRupees } from '../lib/money';
import { planFor, sumFunds } from '../lib/plan';
import type { FinanceState } from '../lib/types';
import { Invalid } from '../lib/validate';
import { useStore } from '../store';
import { when } from '../components/SaveStatus';
import { Dialog } from '../components/Dialog';

interface Loaded {
  /** One id for this restore, so pressing twice or retrying cannot do it twice. */
  id: string;
  file: string;
  savedAt: string;
  next: FinanceState;
  now: StateReply;
}

const facts = (s: FinanceState, month: string): [string, string][] => {
  const funds = fundMonth(s, month);
  const plan = planFor(s.plans, month);
  return [
    ['Starts in', monthName(s.startMonth)],
    ['Starting money', formatRupees(sumFunds(s.startBalance))],
    ['Expenses', String(s.expenses.length)],
    ['Total spent', formatRupees(total(s.expenses))],
    ['Moves between funds', String(s.moves.length)],
    ['Both salaries', formatRupees(plan.salaries.jinesh + plan.salaries.keerthi)],
    ['Left to spend', formatRupees(leftToSpend(funds))],
    ['Emergency', formatRupees(funds.emergency.balance)]
  ];
};

export function Backup({ onRestored }: { onRestored: () => void }) {
  const { today, month, pending, sync, say } = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (e) {
      setProblem(e instanceof Invalid ? `${e.message}.` : 'The service could not be reached. Nothing was changed. Try again when you are connected.');
    } finally {
      setBusy(false);
    }
  };
  const save = (kind: 'sheet' | 'backup') =>
    attempt(async () => {
      const { state, marks } = await sync.latest();
      if (kind === 'sheet') download(`family-finance-expenses-${today}.csv`, 'text/csv;charset=utf-8', toSpreadsheet(state, marks));
      else download(`family-finance-backup-${today}.json`, 'application/json', toBackup(state, new Date().toISOString()));
    });
  const choose = (file: File | undefined) =>
    attempt(async () => {
      setLoaded(null);
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) throw new Invalid('This file is too large to be a backup');
      const { savedAt, state } = readBackup(await file.text(), today);
      setLoaded({ id: crypto.randomUUID(), file: file.name, savedAt, next: state, now: await sync.latest() });
    });
  const restore = () =>
    attempt(async () => {
      if (!loaded) return;
      const result = await sync.restore(loaded.id, loaded.now.revision, loaded.next);
      setAsking(false);
      if (result === 'done') {
        setLoaded(null);
        if (input.current) input.current.value = '';
        onRestored();
        say('The backup is back in place');
      } else if (result === 'changed') {
        setLoaded({ ...loaded, id: crypto.randomUUID(), now: await sync.latest() });
        setProblem('Something was changed while you were looking. Nothing was replaced. The figures below are now up to date, so check them again.');
      } else setProblem(`${result}. Nothing was replaced.`);
    }).finally(() => setAsking(false));

  const before = loaded && facts(loaded.now.state, month);
  const after = loaded && facts(loaded.next, monthOf(today));

  return (
    <div className="backup">
      <header className="page-head">
        <h1>Backup</h1>
        <p>Your own copy, for your files or if something goes wrong.</p>
      </header>
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
      <div className="plan-in">
        <section aria-labelledby="b-save">
          <h2 id="b-save">Save a copy</h2>
          <p className="help">
            The spreadsheet lists every expense and the starting money, and opens in Excel, Numbers or Google Sheets. The full backup also holds the
            salaries, plans and moves, and is the one that can be put back here. Both files can be read by anyone who has them, so
            keep them somewhere private.
          </p>
          {pending.length > 0 && <p className="error">Changes that are not saved yet will not be in the file.</p>}
          <div className="ask-buttons">
            <button type="button" className="primary" disabled={busy} onClick={() => save('backup')}>
              Full backup
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => save('sheet')}>
              Spreadsheet
            </button>
          </div>
        </section>

        <section aria-labelledby="b-back">
          <h2 id="b-back">Put a backup back</h2>
          <p className="help">Pick a full backup file. You see what would change first. Nothing is replaced until you confirm.</p>
          {pending.length > 0 ? (
            <p className="error">First wait until all changes are saved, or answer the ones that ask.</p>
          ) : (
            <div className="field">
              <label htmlFor="b-file">Backup file</label>
              <input id="b-file" ref={input} type="file" accept=".json,application/json" disabled={busy} onChange={e => choose(e.target.files?.[0])} />
            </div>
          )}
          {loaded && before && after && pending.length === 0 && (
            <>
              <table className="compare">
                <caption>
                  {loaded.file}
                  {loaded.savedAt && !Number.isNaN(Date.parse(loaded.savedAt)) ? `, saved ${when(loaded.savedAt, today)}` : ''}
                </caption>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Now</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  {before.map(([name, value], i) => (
                    <tr key={name} data-changes={value !== after[i][1] || undefined}>
                      <th scope="row">{name}</th>
                      <td>{value}</td>
                      <td>{after[i][1]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="danger" disabled={busy} onClick={() => setAsking(true)}>
                Replace with this backup
              </button>
            </>
          )}
        </section>
      </div>
      {asking && loaded && (
        <Dialog title="Replace everything?" onClose={() => setAsking(false)}>
          <div className="expense-form">
            <p>
              All {loaded.now.state.expenses.length} expenses, the plans, the moves and the starting money in the shared record will be replaced, for both
              of you. This cannot be undone here, so save a full backup of what is there now first.
            </p>
            <button type="button" className="secondary" disabled={busy} onClick={() => save('backup')}>
              Save what is there now
            </button>
            <div className="form-end">
              <button type="button" className="danger" disabled={busy} onClick={restore}>
                Replace everything
              </button>
              <button type="button" className="secondary" onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
