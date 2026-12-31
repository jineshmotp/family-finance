import { itemKey, START, type ChangeReply, type Current, type Mark, type Op, type StateReply } from '../src/lib/api';
import type { Expense, FinanceState, FundId, Move, PersonId, PlanVersion, StartingMoney } from '../src/lib/types';
import { emptyState, Invalid } from '../src/lib/validate';

interface Stamp {
  version: number;
  deleted: number;
  changed_by: PersonId;
  changed_at: string;
}
type ExpenseRow = Stamp & { id: string; amount: number; fund: FundId; note: string; paid_by: PersonId; date: string };
type MoveRow = Stamp & { id: string; amount: number; from_fund: FundId; to_fund: FundId; month: string };
type PlanRow = Stamp & { from_month: string; body: string };

const toExpense = (r: ExpenseRow): Expense => ({ id: r.id, amount: r.amount, fund: r.fund, note: r.note, paidBy: r.paid_by, date: r.date });
const toMove = (r: MoveRow): Move => ({ id: r.id, amount: r.amount, from: r.from_fund, to: r.to_fund, month: r.month });
const toPlan = (r: PlanRow): PlanVersion => JSON.parse(r.body);
type StartRow = Stamp & { start_month: string; start_balance: string; start_set: number };
const START_ROW = `SELECT revision, start_month, start_balance, start_set, start_version AS version, 0 AS deleted,
  start_by AS changed_by, start_at AS changed_at FROM meta WHERE id = 1`;
const toStart = (r: StartRow): StartingMoney => ({
  startMonth: r.start_month,
  startBalance: JSON.parse(r.start_balance),
  ...(r.start_set && { startSet: true as const })
});
const toMark = (r: Stamp): Mark => ({
  version: r.version,
  by: r.changed_by,
  at: r.changed_at,
  ...(r.deleted ? { deleted: true } : {})
});

export class Conflict extends Error {
  constructor(readonly current: Current) {
    super('conflict');
  }
}

export interface Meta {
  revision: number;
  startMonth: string;
}

const insertRest = (db: D1Database, s: FinanceState, person: PersonId, at: string): D1PreparedStatement[] => {
  const out: D1PreparedStatement[] = [];
  // Rows go in as JSON, a part at a time, to stay inside D1's limits on statements and text size.
  const inParts = (rows: unknown[], sql: string) => {
    for (let i = 0; i < rows.length; i += 2000)
      out.push(db.prepare(sql).bind(JSON.stringify(rows.slice(i, i + 2000)), person, at));
  };
  const rest = `(SELECT revision FROM meta WHERE id = 1), ?2, ?3 FROM json_each(?1) ORDER BY key`;
  inParts(
    s.expenses,
    `INSERT INTO expenses (id, amount, fund, note, paid_by, date, version, changed_by, changed_at)
     SELECT value->>'id', value->>'amount', value->>'fund', value->>'note', value->>'paidBy', value->>'date', ${rest}`
  );
  inParts(
    s.moves,
    `INSERT INTO moves (id, amount, from_fund, to_fund, month, version, changed_by, changed_at)
     SELECT value->>'id', value->>'amount', value->>'from', value->>'to', value->>'month', ${rest}`
  );
  inParts(
    s.plans,
    `INSERT INTO plans (from_month, body, version, changed_by, changed_at)
     SELECT value->>'from', value, ${rest}`
  );
  return out;
};

/** The first request ever starts an empty record. */
export async function readMeta(db: D1Database, today: string, person: PersonId): Promise<Meta> {
  const read = () =>
    db.prepare('SELECT revision, start_month AS startMonth FROM meta WHERE id = 1').first<Meta>();
  const meta = await read();
  if (meta) return meta;
  const s = emptyState(today);
  try {
    await db.batch([
      db.prepare('INSERT INTO meta (id, revision, start_month, start_balance) VALUES (1, 1, ?1, ?2)').bind(s.startMonth, JSON.stringify(s.startBalance)),
      ...insertRest(db, s, person, new Date().toISOString())
    ]);
  } catch (e) {
    // Both people can open it at the same moment; the first one wins.
    if (!(await read())) throw e;
  }
  return (await read())!;
}

export async function readAll(db: D1Database): Promise<Pick<StateReply, 'revision' | 'state' | 'marks'>> {
  // One batch is one transaction, so the four parts belong together.
  const [meta, expenses, moves, plans] = await db.batch([
    db.prepare(START_ROW),
    db.prepare('SELECT * FROM expenses WHERE deleted = 0 ORDER BY seq'),
    db.prepare('SELECT * FROM moves WHERE deleted = 0 ORDER BY seq'),
    db.prepare('SELECT * FROM plans WHERE deleted = 0 ORDER BY from_month')
  ]);
  const m = meta.results[0] as StartRow & { revision: number };
  const [e, v, p] = [expenses.results as ExpenseRow[], moves.results as MoveRow[], plans.results as PlanRow[]];
  return {
    revision: m.revision,
    state: {
      ...toStart(m),
      plans: p.map(toPlan),
      expenses: e.map(toExpense),
      moves: v.map(toMove)
    },
    marks: Object.fromEntries([
      ...e.map(r => [`expense:${r.id}`, toMark(r)]),
      ...v.map(r => [`move:${r.id}`, toMark(r)]),
      ...p.map(r => [`plan:${r.from_month}`, toMark(r)]),
      ...(m.version ? [[START, toMark(m)]] : [])
    ])
  };
}

const TABLES = {
  expense: ['expenses', 'id', 'version'],
  move: ['moves', 'id', 'version'],
  plan: ['plans', 'from_month', 'version'],
  start: ['meta', 'id', 'start_version']
} as const;
type Table = keyof typeof TABLES;

/** Nothing may lie before the first month, where it would not count. Checked in the same transaction as the write. */
function monthRule(op: Op): { sql: string; month: string; message: string } {
  switch (op.kind) {
    case 'expense.put':
    case 'move.put':
      return {
        sql: `?1 >= (SELECT start_month FROM meta WHERE id = 1)`,
        month: 'date' in op.value ? op.value.date.slice(0, 7) : op.value.month,
        message: 'It is from before the month this record starts in'
      };
    case 'start.put':
      return {
        sql: `NOT EXISTS (SELECT 1 FROM expenses WHERE deleted = 0 AND date < ?1 || '-01')
          AND NOT EXISTS (SELECT 1 FROM moves WHERE deleted = 0 AND month < ?1)`,
        month: op.value.startMonth,
        message: 'There are expenses or moves from before that month, and they would stop counting'
      };
    default:
      return { sql: '?1 IS NOT NULL', month: '', message: '' };
  }
}

async function readCurrent(db: D1Database, table: Table, key: string): Promise<Current> {
  if (table === 'start') {
    const row = await db.prepare(START_ROW).first<StartRow>();
    return row?.version ? { value: toStart(row), mark: toMark(row) } : null;
  }
  const [name, column] = TABLES[table];
  const row = await db.prepare(`SELECT * FROM ${name} WHERE ${column} = ?1`).bind(key).first();
  if (!row) return null;
  const value =
    table === 'expense' ? toExpense(row as unknown as ExpenseRow) : table === 'move' ? toMove(row as unknown as MoveRow) : toPlan(row as unknown as PlanRow);
  return { value, mark: toMark(row as unknown as Stamp) };
}

const nextRevision = (db: D1Database) => db.prepare('UPDATE meta SET revision = revision + 1 WHERE id = 1');
const REVISION = '(SELECT revision FROM meta WHERE id = 1)';

const applied = async (db: D1Database, opId: string, deleted: boolean): Promise<ChangeReply | null> => {
  const done = await db
    .prepare('SELECT o.version, o.person, o.at, m.revision FROM ops o JOIN meta m WHERE o.id = ?1')
    .bind(opId)
    .first<{ version: number; person: PersonId; at: string; revision: number }>();
  return done && { revision: done.revision, mark: { version: done.version, by: done.person, at: done.at, ...(deleted ? { deleted } : {}) } };
};

/** Makes one change if `base` is still the version the person saw. A repeated `opId` answers as it did the first time. */
export async function change(db: D1Database, opId: string, base: number, op: Op, person: PersonId): Promise<ChangeReply> {
  const at = new Date().toISOString();
  const key = itemKey(op);
  const table = key.slice(0, key.indexOf(':')) as Table;
  const id = key.slice(key.indexOf(':') + 1);
  const [name, column, version] = TABLES[table];
  const rule = monthRule(op);
  const deleted = op.kind.endsWith('.delete');
  const stamp = `version = ${REVISION}, changed_by = excluded.changed_by, changed_at = excluded.changed_at, deleted = 0`;

  const write = (): D1PreparedStatement => {
    switch (op.kind) {
      case 'expense.put': {
        const e = op.value;
        return db
          .prepare(
            `INSERT INTO expenses (id, amount, fund, note, paid_by, date, version, changed_by, changed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ${REVISION}, ?7, ?8)
             ON CONFLICT (id) DO UPDATE SET amount = excluded.amount, fund = excluded.fund, note = excluded.note,
               paid_by = excluded.paid_by, date = excluded.date, ${stamp}`
          )
          .bind(e.id, e.amount, e.fund, e.note, e.paidBy, e.date, person, at);
      }
      case 'move.put': {
        const m = op.value;
        return db
          .prepare(
            `INSERT INTO moves (id, amount, from_fund, to_fund, month, version, changed_by, changed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ${REVISION}, ?6, ?7)
             ON CONFLICT (id) DO UPDATE SET amount = excluded.amount, from_fund = excluded.from_fund,
               to_fund = excluded.to_fund, month = excluded.month, ${stamp}`
          )
          .bind(m.id, m.amount, m.from, m.to, m.month, person, at);
      }
      case 'plan.put':
        return db
          .prepare(
            `INSERT INTO plans (from_month, body, version, changed_by, changed_at)
             VALUES (?1, ?2, ${REVISION}, ?3, ?4)
             ON CONFLICT (from_month) DO UPDATE SET body = excluded.body, ${stamp}`
          )
          .bind(op.value.from, JSON.stringify(op.value), person, at);
      case 'start.put':
        return db
          .prepare(
            `UPDATE meta SET start_month = ?1, start_balance = ?2, start_set = ?3, start_version = revision, start_by = ?4, start_at = ?5
             WHERE id = 1`
          )
          .bind(op.value.startMonth, JSON.stringify(op.value.startBalance), op.value.startSet ? 1 : 0, person, at);
      default:
        return db
          .prepare(`UPDATE ${name} SET deleted = 1, version = ${REVISION}, changed_by = ?2, changed_at = ?3 WHERE ${column} = ?1`)
          .bind(id, person, at);
    }
  };

  try {
    const results = await db.batch([
      db
        .prepare(
          `INSERT INTO ops (id, kind, item, person, at, version, guard)
           VALUES (?2, ?3, ?4, ?5, ?6, ${REVISION} + 1,
             CASE WHEN COALESCE((SELECT ${version} FROM ${name} WHERE ${column} = ?7), 0) = ?8 AND ${rule.sql} THEN 1 END)`
        )
        .bind(rule.month, opId, op.kind, key, person, at, id, base),
      nextRevision(db),
      write(),
      db.prepare('SELECT revision FROM meta WHERE id = 1')
    ]);
    const { revision } = results[3].results[0] as { revision: number };
    return { revision, mark: { version: revision, by: person, at, ...(deleted ? { deleted } : {}) } };
  } catch (e) {
    const before = await applied(db, opId, deleted);
    if (before) return before;
    const current = await readCurrent(db, table, id);
    if ((current?.mark.version ?? 0) !== base) throw new Conflict(current);
    if (!(await db.prepare(`SELECT 1 WHERE ${rule.sql}`).bind(rule.month).first())) throw new Invalid(rule.message);
    throw e;
  }
}

/** Swaps the whole record for another, all or nothing, if nobody changed anything since `expected`. */
export async function replaceAll(db: D1Database, opId: string, expected: number, s: FinanceState, person: PersonId) {
  const at = new Date().toISOString();
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO ops (id, kind, item, person, at, version, guard)
           VALUES (?1, 'restore', 'all', ?2, ?3, ${REVISION} + 1, CASE WHEN ${REVISION} = ?4 THEN 1 END)`
        )
        .bind(opId, person, at, expected),
      db
        .prepare(
          `UPDATE meta SET revision = revision + 1, start_month = ?1, start_balance = ?2, start_set = ?3,
             start_version = revision + 1, start_by = ?4, start_at = ?5 WHERE id = 1`
        )
        .bind(s.startMonth, JSON.stringify(s.startBalance), s.startSet ? 1 : 0, person, at),
      db.prepare('DELETE FROM expenses'),
      db.prepare('DELETE FROM moves'),
      db.prepare('DELETE FROM plans'),
      ...insertRest(db, s, person, at)
    ]);
  } catch (e) {
    if (await applied(db, opId, false)) return;
    const meta = await db.prepare('SELECT revision FROM meta WHERE id = 1').first<{ revision: number }>();
    if (meta?.revision !== expected) throw new Conflict(null);
    throw e;
  }
}
