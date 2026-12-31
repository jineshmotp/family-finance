import { useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { FUND_IDS, FUNDS, PEOPLE, PERSON_IDS } from '../data/funds';
import type { FundId, PerFund, PersonId, PlanVersion, Split } from '../lib/types';
import { monthName, monthOnly } from '../lib/dates';
import { fundMonth } from '../lib/ledger';
import { formatRupees, parsePercent, parseRupees, toInput } from '../lib/money';
import { checkSplit, convertSplit, emergencyGoal, fitSplit, monthPlan, perFund, planFor, sumFunds } from '../lib/plan';
import { useStore } from '../store';
import type { Base } from '../sync';
import { Icon } from '../components/Icon';
import RubberSegment from '../components/reactbits/RubberSegment';

/** What is typed, kept as text until it is saved. */
export interface Draft {
  salaries: Record<PersonId, string>;
  costs: { id: string; name: string; amount: string; essential: boolean }[];
  mode: Split['mode'];
  values: PerFund<string>;
  everyday: string;
  months: string;
  /** The plan version these edits started from. */
  base?: { month: string; version: Base };
}

const splitValues = (split: Split): PerFund<string> =>
  perFund(id => toInput(split.mode === 'percent' ? split.percent[id] : split.amount[id]));

const toDraft = (plan: PlanVersion): Draft => ({
  salaries: { jinesh: toInput(plan.salaries.jinesh), keerthi: toInput(plan.salaries.keerthi) },
  costs: plan.fixedCosts.map(c => ({ ...c, amount: toInput(c.amount) })),
  mode: plan.split.mode,
  values: splitValues(plan.split),
  everyday: toInput(plan.everydayEssentials),
  months: String(plan.targetMonths)
});

function fromDraft(draft: Draft, month: string): { plan: PlanVersion; bad: Set<string> } {
  const bad = new Set<string>();
  // An empty field counts as zero; anything unreadable is marked.
  const read = (key: string, text: string, parse: (t: string) => number | null) => {
    if (!text.trim()) return 0;
    const value = parse(text);
    if (value === null) bad.add(key);
    return value ?? 0;
  };
  const whole = (t: string) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : null);
  const parse = draft.mode === 'percent' ? parsePercent : parseRupees;
  const values = perFund(id => read(id, draft.values[id], parse));
  return {
    bad,
    plan: {
      from: month,
      salaries: {
        jinesh: read('jinesh', draft.salaries.jinesh, parseRupees),
        keerthi: read('keerthi', draft.salaries.keerthi, parseRupees)
      },
      fixedCosts: draft.costs.map(c => ({
        id: c.id,
        name: c.name.trim() || 'Unnamed cost',
        amount: read(c.id, c.amount, parseRupees),
        essential: c.essential
      })),
      split: draft.mode === 'percent' ? { mode: 'percent', percent: values } : { mode: 'amount', amount: values },
      everydayEssentials: read('everyday', draft.everyday, parseRupees),
      targetMonths: read('months', draft.months, whole)
    }
  };
}

const percentText = (points: number) => `${toInput(points)}%`;

export function Plan({ draft, setDraft }: { draft: Draft | null; setDraft: (d: Draft | null) => void }) {
  const { state, month, putPlan, removePlan, say, baseOf } = useStore();
  const saved = planFor(state.plans, month);
  const form = draft ?? toDraft(saved);
  const { plan, bad } = useMemo(() => fromDraft(form, month), [form, month]);
  const result = monthPlan(plan);
  const check = checkSplit(plan);
  const dirty = JSON.stringify(plan) !== JSON.stringify(fromDraft(toDraft(saved), month).plan);
  const canSave = dirty && check.ok && bad.size === 0;

  const change = (part: Partial<Draft>) => setDraft({ base: { month, version: baseOf(`plan:${month}`) }, ...form, ...part });
  const setValue = (id: FundId, text: string) => change({ values: { ...form.values, [id]: text } });
  const setCost = (id: string, part: Partial<Draft['costs'][number]>) =>
    change({ costs: form.costs.map(c => (c.id === id ? { ...c, ...part } : c)) });
  const setSplit = (split: Split) => change({ mode: split.mode, values: splitValues(split) });

  // The emergency balance as it would be with this plan.
  const balance = fundMonth({ ...state, plans: [...state.plans.filter(p => p.from !== month), plan] }, month).emergency.balance;
  const goal = emergencyGoal(plan, balance, result.shares.emergency, month);

  const save = () => {
    if (!canSave) return;
    const before = state.plans.find(p => p.from === month);
    const base = draft?.base?.month === month ? draft.base.version : 0;
    const undo = putPlan(plan, base);
    setDraft(null);
    say(`New plan from ${monthOnly(month)}`, () => (before ? putPlan(before, undo) : removePlan(month, undo)));
  };

  const costInput = (key: string) => ({
    inputMode: 'decimal' as const,
    autoComplete: 'off',
    'aria-invalid': bad.has(key) || undefined
  });

  return (
    <form
      className="plan"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
      noValidate
    >
      <header className="page-head">
        <h1>Saving plan</h1>
        <p>Changes count from {monthName(month)}. Earlier months keep the plan they had.</p>
      </header>

      <div className="plan-in">
        <section aria-labelledby="p-salary">
          <h2 id="p-salary">Monthly salaries</h2>
          <div className="pair">
            {PERSON_IDS.map(id => (
              <div className="field" key={id}>
                <label htmlFor={`s-${id}`}>{PEOPLE[id]}</label>
                <Rupees>
                  <input
                    id={`s-${id}`}
                    {...costInput(id)}
                    value={form.salaries[id]}
                    onChange={e => change({ salaries: { ...form.salaries, [id]: e.target.value } })}
                  />
                </Rupees>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="p-fixed">
          <h2 id="p-fixed">Fixed costs</h2>
          <p className="help">
            Taken out before the funds are filled, so do not add these again as expenses. Tick the ones you could not stop
            paying in an emergency.
          </p>
          <ul className="costs">
            {form.costs.map(c => (
              <li key={c.id}>
                <input
                  className="cost-name"
                  aria-label="Name of fixed cost"
                  value={c.name}
                  maxLength={40}
                  placeholder="Name"
                  onChange={e => setCost(c.id, { name: e.target.value })}
                />
                <Rupees>
                  <input
                    aria-label={`Amount for ${c.name || 'this cost'}`}
                    {...costInput(c.id)}
                    value={c.amount}
                    onChange={e => setCost(c.id, { amount: e.target.value })}
                  />
                </Rupees>
                <label className="tick">
                  <input type="checkbox" checked={c.essential} onChange={e => setCost(c.id, { essential: e.target.checked })} />
                  Essential
                </label>
                <button
                  type="button"
                  className="round"
                  aria-label={`Remove ${c.name || 'this cost'}`}
                  onClick={() => change({ costs: form.costs.filter(x => x.id !== c.id) })}
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              change({ costs: [...form.costs, { id: crypto.randomUUID(), name: '', amount: '', essential: true }] })
            }
          >
            Add a fixed cost
          </button>
        </section>

        <section aria-labelledby="p-split">
          <header className="section-head">
            <h2 id="p-split">Split between funds</h2>
            <RubberSegment
              aria-label="Split by"
              items={[
                { value: 'percent', label: 'Percent' },
                { value: 'amount', label: 'Rupees' }
              ]}
              value={form.mode}
              onChange={v => setSplit(convertSplit(plan.split, result.toShare, v === 'amount' ? 'amount' : 'percent'))}
              trackColor="var(--track)"
              thumbColor="var(--strong)"
              textColor="var(--ink)"
              activeTextColor="var(--on-strong)"
              squash={0}
            radius={22}
            />
          </header>
          <ul className="split">
            {FUND_IDS.map(id => {
              const isPercent = form.mode === 'percent';
              const points = plan.split.mode === 'percent' ? plan.split.percent[id] : plan.split.amount[id];
              const max = isPercent ? 100 : Math.max(result.toShare, points, 100) / 100;
              return (
                <li key={id} className={id}>
                  <label htmlFor={`v-${id}`}>
                    <i className={`dot ${id}`} />
                    {FUNDS[id].name}
                  </label>
                  <input
                    type="range"
                    aria-label={`${FUNDS[id].name} slider`}
                    min={0}
                    max={max}
                    step={isPercent ? 1 : 100}
                    value={points / 100}
                    style={{ '--at': `${Math.min(100, points / max)}%` } as CSSProperties}
                    aria-valuetext={isPercent ? percentText(points) : formatRupees(points)}
                    onChange={e => setValue(id, e.target.value)}
                  />
                  <span className={isPercent ? 'unit percent' : 'unit rupees'}>
                    <input id={`v-${id}`} {...costInput(id)} value={form.values[id]} onChange={e => setValue(id, e.target.value)} />
                  </span>
                  <span className="share">
                    {isPercent
                      ? formatRupees(result.shares[id])
                      : result.toShare > 0
                        ? percentText(Math.round((points * 10_000) / result.toShare))
                        : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="p-goal">
          <h2 id="p-goal">Emergency target</h2>
          <div className="pair">
            <div className="field">
              <label htmlFor="g-day">Everyday essentials a month</label>
              <Rupees>
                <input id="g-day" {...costInput('everyday')} value={form.everyday} onChange={e => change({ everyday: e.target.value })} />
              </Rupees>
            </div>
            <div className="field">
              <label htmlFor="g-months">Months to cover</label>
              <input
                id="g-months"
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={bad.has('months') || undefined}
                value={form.months}
                onChange={e => change({ months: e.target.value })}
              />
            </div>
          </div>
          <p className="help">
            Food, medicine and travel you cannot do without. Essential fixed costs are added, which makes{' '}
            {formatRupees(goal.essentialMonth)} a month.
          </p>
        </section>
      </div>

      <aside className="plan-out" aria-labelledby="p-result">
        <h2 id="p-result">Each month</h2>
        <PlanBar plan={plan} />
        <dl>
          <div>
            <dt>Both salaries</dt>
            <dd>{formatRupees(result.income)}</dd>
          </div>
          <div>
            <dt>
              <i className="dot fixed" />
              Fixed costs
            </dt>
            <dd>−{formatRupees(result.fixed)}</dd>
          </div>
          <div className="sum">
            <dt>To share</dt>
            <dd>{formatRupees(result.toShare)}</dd>
          </div>
          {FUND_IDS.map(id => (
            <div key={id}>
              <dt>
                <i className={`dot ${id}`} />
                {FUNDS[id].name}
              </dt>
              <dd>{formatRupees(result.shares[id])}</dd>
            </div>
          ))}
          {check.ok && result.unassigned > 0 && (
            <div>
              <dt>
                <i className="dot none" />
                Not in any fund
              </dt>
              <dd>{formatRupees(result.unassigned)}</dd>
            </div>
          )}
        </dl>

        <p className="goal">
          {goal.target === 0
            ? 'Set the months to cover to get an emergency target.'
            : goal.remaining === 0
              ? `The emergency fund has reached its target of ${formatRupees(goal.target)}.`
              : `The emergency target is ${formatRupees(goal.target)}. ${
                  goal.monthsToGo === null
                    ? 'With no monthly share it has no finish date.'
                    : `At this rate you reach it in ${monthName(goal.doneBy!)}, ${goal.monthsToGo} ${goal.monthsToGo === 1 ? 'month' : 'months'} from now.`
                }`}
        </p>
      </aside>

      {(dirty || !check.ok || result.shortfall > 0) && (
        <div className="save">
          <div role="status">
            {bad.size > 0 && <p className="error">One of the figures cannot be read. Use numbers only, such as 1250.</p>}
            {bad.size === 0 && !check.ok && (
              <p className="error">
                {'overPercent' in check
                  ? `The split adds up to ${percentText(sumFunds(plan.split.mode === 'percent' ? plan.split.percent : perFund(() => 0)))}. Take off ${percentText(check.overPercent)}.`
                  : `The funds need ${formatRupees(check.overAmount)} more than there is to share.`}
              </p>
            )}
            {result.shortfall > 0 && (
              <p className="error">Fixed costs are {formatRupees(result.shortfall)} more than both salaries.</p>
            )}
          </div>
          {bad.size === 0 && !check.ok && (
            <button type="button" className="secondary" onClick={() => setSplit(fitSplit(plan.split, result.toShare))}>
              Scale to fit
            </button>
          )}
          <div className="save-buttons">
            <button type="submit" className="primary" disabled={!canSave}>
              Save plan
            </button>
            {dirty && (
              <button type="button" className="secondary" onClick={() => setDraft(null)}>
                Undo changes
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}

const Rupees = ({ children }: { children: ReactNode }) => <span className="unit rupees">{children}</span>;

/** Where one month's money goes. The list below it carries every number. */
function PlanBar({ plan }: { plan: PlanVersion }) {
  const root = useRef<HTMLDivElement>(null);
  const r = monthPlan(plan);
  const parts = [r.fixed, ...FUND_IDS.map(id => r.shares[id]), r.unassigned];
  const whole = Math.max(1, parts.reduce((a, b) => a + b, 0));
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>('i', root.current).forEach((el, i) => {
        gsap.to(el, {
          flexGrow: parts[i] / whole,
          duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.35,
          ease: 'power2.out',
          overwrite: true
        });
      });
    },
    { scope: root, dependencies: parts }
  );
  return (
    <div className="plan-bar" ref={root} aria-hidden="true">
      {['fixed', ...FUND_IDS, 'none'].map((name, i) => (
        <i key={name} className={name} hidden={parts[i] === 0} />
      ))}
    </div>
  );
}
