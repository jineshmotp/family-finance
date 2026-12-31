import type { Paise } from './types';

/** 10 crore rupees. Keeps every product well inside safe integers. */
export const MAX_PAISE: Paise = 10_00_00_000 * 100;

/** Reads "1,250", "₹1250.5" or "1250.50" into paise without using decimals. Null if it is not an amount. */
export function parseRupees(text: string): Paise | null {
  const clean = text.replace(/[₹,\s]/g, '');
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(clean);
  if (!match || (!match[1] && !match[2])) return null;
  const paise = Number(match[1] || '0') * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise <= MAX_PAISE ? paise : null;
}

/** Indian grouping: 12345678 becomes "1,23,45,678". */
export function groupIndian(whole: number): string {
  const digits = String(whole);
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',')},${digits.slice(-3)}`;
}

/** "₹1,23,456", or with paise only when there are some. */
export function formatRupees(paise: Paise): string {
  const size = Math.abs(paise);
  const rest = size % 100;
  const text = `₹${groupIndian((size - rest) / 100)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
  return paise < 0 ? `−${text}` : text;
}

/** For filling an input: "1250" or "1250.50". */
export function toInput(paise: Paise): string {
  const rest = paise % 100;
  return `${(paise - rest) / 100}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** Reads "33.33" into 3333 hundredths of a percent. Null if it is not 0 to 100. */
export function parsePercent(text: string): number | null {
  const value = parseRupees(text.replace('%', ''));
  return value !== null && value <= 10_000 ? value : null;
}
