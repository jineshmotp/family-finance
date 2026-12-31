import { FUND_IDS, FUNDS, PEOPLE } from '../data/funds';
import type { Mark } from './api';
import { filterExpenses } from './ledger';
import type { DateKey, FinanceState } from './types';
import { Invalid, readState } from './validate';

const FORMAT = 'family-finance-backup';

/** Quoted, and never read as a formula by a spreadsheet program. */
const cell = (value: string): string => `"${(/^\s*[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
const plain = (paise: number) => 
  `${paise < 0 ? '-' : ''}${Math.floor(Math.abs(paise) / 100)}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;

/** Every expense, newest first, then the starting money in columns of its own, so adding up the expenses stays right. Opens in Excel, Numbers and Google Sheets. */
export function toSpreadsheet(state: FinanceState, marks: Record<string, Mark>): string {
  const rows = filterExpenses(state.expenses, {}).map(e => {
    const mark = marks[`expense:${e.id}`];
    return [
      e.date,
      plain(e.amount),
      cell(FUNDS[e.fund].name),
      cell(e.note),
      cell(PEOPLE[e.paidBy]),
      cell(mark ? PEOPLE[mark.by] : ''),
      mark?.at ?? ''
    ].join(',');
  });
  const start = [
    '',
    'Counts from,,Fund,Starting money in rupees',
    ...FUND_IDS.map(id => `${state.startMonth}-01,,${cell(FUNDS[id].name)},${plain(state.startBalance[id])}`)
  ];
  // The first character tells Excel the text is UTF-8.
  return `\uFEFF${['Date,Amount in rupees,Fund,Note,Paid by,Last changed by,Last changed at', ...rows, ...start].join('\r\n')}\r\n`;
}

export const toBackup = (state: FinanceState, at: string): string =>
  JSON.stringify({ format: FORMAT, formatVersion: 1, savedAt: at, record: state }, null, 2);

export function readBackup(text: string, today: DateKey): { savedAt: string; state: FinanceState } {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Invalid('This file is not a backup, or it is damaged');
  }
  if (file?.format !== FORMAT) throw new Invalid('This file is not a backup from this site');
  if (file.formatVersion !== 1) throw new Invalid('This backup is from a newer version of the site');
  return { savedAt: typeof file.savedAt === 'string' ? file.savedAt : '', state: readState(file.record, today) };
}

export function download(name: string, type: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
