import { useEffect, useRef, useState } from 'react';
import type { Expense } from './lib/types';
import { PEOPLE, PERSON_IDS } from './data/funds';
import { sampleState } from './data/sample';
import { useStore } from './store';
import { useRoute, type Page } from './route';
import { Home } from './screens/Home';
import { Expenses } from './screens/Expenses';
import { Plan, type Draft } from './screens/Plan';
import { Dialog } from './components/Dialog';
import { ExpenseForm } from './components/ExpenseForm';
import { Icon } from './components/Icon';
import { useTheme } from './theme';
import RubberSegment from './components/reactbits/RubberSegment';
import SwipeToast from './components/reactbits/SwipeToast';

const PAGES: { page: Page; href: string; label: string }[] = [
  { page: 'home', href: '#/', label: 'Home' },
  { page: 'expenses', href: '#/expenses', label: 'Expenses' },
  { page: 'plan', href: '#/plan', label: 'Plan' }
];

export function App() {
  const store = useStore();
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const [sheet, setSheet] = useState<Expense | 'new' | null>(null);
  // Kept here so an unsaved plan survives a look at another page.
  const [draft, setDraft] = useState<Draft | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstPage = useRef(true);

  useEffect(() => {
    document.title = `${PAGES.find(p => p.page === route.page)!.label}, Family finance`;
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route.page]);

  const reset = () => {
    const before = store.state;
    store.replace(sampleState(store.today));
    setDraft(null);
    store.say('Sample figures are back', () => store.replace(before));
  };

  return (
    <div className="shell">
      <a
        className="skip"
        href="#main"
        onClick={e => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <p className="strip">Sample figures. What you add stays in this browser only.</p>
      <header className="top">
        <p className="brand">
          <img src="/icon.svg" alt="" width="28" height="28" />
          <span>Family finance</span>
        </p>
        <nav className="nav" aria-label="Main">
          {PAGES.map(p => (
            <a key={p.page} href={p.href} aria-current={route.page === p.page ? 'page' : undefined}>
              <Icon name={p.page} />
              {p.label}
            </a>
          ))}
          <button type="button" className="nav-add" onClick={() => setSheet('new')}>
            <Icon name="add" />
            Add
          </button>
        </nav>
        <div className="viewer">
          <span id="viewer-label">Preview as</span>
          <RubberSegment
            aria-label="Preview as. This is not a login."
            items={PERSON_IDS.map(id => ({ value: id, label: PEOPLE[id] }))}
            value={store.person}
            onChange={v => store.setPerson(PERSON_IDS.find(id => id === v)!)}
            trackColor="var(--track)"
            thumbColor="var(--strong)"
            textColor="var(--ink)"
            activeTextColor="var(--on-strong)"
            size="md"
            squash={0}
            radius={22}
          />
          <button
            type="button"
            className="round theme"
            aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            onClick={toggleTheme}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1}>
        {store.saveFailed && (
          <p className="alert" role="alert">
            This browser is not letting the site save. Your changes will be lost when you close the page.
          </p>
        )}
        {route.page === 'home' && <Home onEdit={setSheet} />}
        {route.page === 'expenses' && (
          <Expenses key={`${route.fund}-${route.month}`} fund={route.fund} month={route.month} onEdit={setSheet} />
        )}
        {route.page === 'plan' && <Plan draft={draft} setDraft={setDraft} />}
        <footer className="note">
          <p>
            This is a design preview with invented sample figures. Anything you add stays in this browser on this device
            and is not shared. Switching between Jinesh and Keerthi is a preview, not a login. Please do not enter real
            salaries or bank details yet.
          </p>
          <button type="button" className="link" onClick={reset}>
            Reset sample figures
          </button>
        </footer>
      </main>

      {sheet && (
        <Dialog title={sheet === 'new' ? 'Add expense' : 'Edit expense'} onClose={() => setSheet(null)}>
          <ExpenseForm expense={sheet === 'new' ? undefined : sheet} onDone={() => setSheet(null)} focusAmount />
        </Dialog>
      )}

      {store.toast && (
        <SwipeToast
          key={store.toast.id}
          title={store.toast.title}
          actionLabel={store.toast.undo ? 'Undo' : ''}
          onAction={store.toast.undo}
          onClose={store.closeToast}
          background="var(--strong)"
          color="var(--on-strong)"
          fuseColor="#8A9AB5"
          radius={22}
          duration={6000}
          slideMs={220}
          closeButton
        />
      )}
    </div>
  );
}
