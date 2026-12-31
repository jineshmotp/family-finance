import type { DateKey, MonthKey } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const dateKey = (d: Date): DateKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (date: DateKey): MonthKey => date.slice(0, 7);

export function addMonths(month: MonthKey, count: number): MonthKey {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export function addDays(date: DateKey, count: number): DateKey {
  const [y, m, d] = date.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + count));
}

/** Every month from first to last, both included. Empty if last is before first. */
export function monthRange(first: MonthKey, last: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) out.push(m);
  return out;
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Days left in the month, today included. */
export const daysLeft = (today: DateKey) => daysInMonth(monthOf(today)) - Number(today.slice(8)) + 1;

const local = (date: DateKey) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const monthName = (month: MonthKey) =>
  local(`${month}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export const monthOnly = (month: MonthKey) => local(`${month}-01`).toLocaleDateString('en-IN', { month: 'long' });

export function dayName(date: DateKey, today: DateKey): string {
  if (date === today) return 'Today';
  const t = local(today);
  if (date === dateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1))) return 'Yesterday';
  return local(date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}
