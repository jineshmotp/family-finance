import { useMemo, useRef, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { FUND_IDS, FUNDS } from '../data/funds';
import type { FundId, MonthKey, Paise, PerFund } from '../lib/types';
import type { FundMonth } from '../lib/ledger';
import { formatRupees } from '../lib/money';
import { monthName, monthRange } from '../lib/dates';
import { Icon } from './Icon';

const REDUCED = '(prefers-reduced-motion: reduce)';
const reduced = () => window.matchMedia(REDUCED).matches;

let stacked = false;

/** A small press on the tin an expense has just come out of. */
export function popFund(fund: FundId) {
  if (reduced()) return;
  requestAnimationFrame(() => {
    const tin = document.querySelector(`[data-tin="${fund}"]`);
    if (tin) gsap.fromTo(tin, { y: 8 }, { y: 0, duration: 0.5, ease: 'back.out(3)', overwrite: true, clearProps: 'transform' });
  });
}

interface Props {
  funds: PerFund<FundMonth>;
  target: Paise;
  month: MonthKey;
  firstMonth: MonthKey;
  lastMonth: MonthKey;
  onMonth: (month: MonthKey) => void;
  onCover?: (fund: FundId) => void;
  /** The headline, shown in the lid. */
  children: ReactNode;
}

/** The four funds as a tiffin carrier. The lid changes the month; each tin is filled to what is left. */
export function Carrier({ funds, target, month, firstMonth, lastMonth, onMonth, onCover, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const months = useMemo(() => monthRange(firstMonth, lastMonth), [firstMonth, lastMonth]);
  const at = months.indexOf(month);

  const level = (id: FundId) => {
    const f = funds[id];
    const full = id === 'emergency' ? target : f.carried + f.share + Math.max(0, f.moved);
    return full > 0 ? Math.min(1, Math.max(0, f.balance / full)) : 0;
  };
  const levels = FUND_IDS.map(level);

  // The one opening moment: the tins slide out of the lid, once per visit. Numbers are readable throughout.
  useGSAP(
    () => {
      if (stacked || reduced()) return;
      gsap.from('.tin', {
        y: -46,
        duration: 0.6,
        ease: 'back.out(1.6)',
        stagger: 0.05,
        clearProps: 'transform',
        onComplete: () => {
          stacked = true;
        }
      });
    },
    { scope: root }
  );

  useGSAP(
    () => {
      const fills = gsap.utils.toArray<HTMLElement>('.fill', root.current);
      fills.forEach((el, i) => {
        // Starts empty the first time, then moves from wherever it is.
        if (!el.dataset.ready) gsap.set(el, { xPercent: -100 });
        el.dataset.ready = '1';
        gsap.to(el, { xPercent: levels[i] * 100 - 100, duration: reduced() ? 0 : 0.6, ease: 'power3.out', overwrite: true });
      });
    },
    { scope: root, dependencies: levels }
  );

  return (
    <div className="carrier" ref={root}>
      <div className="handle" aria-hidden="true" />
      <div className="lid">
       <div className="month">
        <button type="button" className="round" aria-label="Earlier month" disabled={at <= 0} onClick={() => onMonth(months[at - 1])}>
          <Icon name="prev" />
        </button>
        <h2 aria-live="polite">{monthName(month)}</h2>
        <button
          type="button"
          className="round"
          aria-label="Later month"
          disabled={at >= months.length - 1}
          onClick={() => onMonth(months[at + 1])}
        >
          <Icon name="next" />
        </button>
       </div>
        {children}
      </div>
      <ul className="tins">
        {FUND_IDS.map((id, i) => {
          const f = funds[id];
          const over = f.balance < 0;
          const had = f.carried + f.share + f.moved;
          return (
            <li key={id} className={`tin ${id}${over ? ' is-over' : ''}`} data-tin={id}>
              <div className="well" aria-hidden="true">
                <div className="fill" />
              </div>
              <a href={`#/expenses?fund=${id}&month=${month}`} className="tin-text">
                <Icon name={id} />
                <span className="tin-name">{FUNDS[id].name}</span>
                <span className="tin-left">
                  {over ? 'Over by ' : ''}
                  {formatRupees(Math.abs(f.balance))}
                  {over ? '' : <small>{id === 'emergency' ? ' saved' : ' left'}</small>}
                </span>
                <span className="tin-sub">
                  {id === 'emergency'
                    ? target > 0
                      ? `${Math.floor(levels[i] * 100)}% of ${formatRupees(target)}`
                      : 'No target set'
                    : `${formatRupees(f.spent)} spent of ${formatRupees(had)}`}
                </span>
              </a>
              {over && onCover && (
                <button type="button" className="cover" onClick={() => onCover(id)}>
                  Cover it
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
