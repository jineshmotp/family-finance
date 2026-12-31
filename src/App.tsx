import { useEffect, useRef, useState } from 'react';
import type { Expense } from './lib/types';
import { PEOPLE } from './data/funds';
import { useStore } from './store';
import { useRoute, type Page } from './route';
import { Home } from './screens/Home';
import { Expenses } from './screens/Expenses';
import { Plan, type Draft } from './screens/Plan';
import { Dialog } from './components/Dialog';
import { ExpenseForm } from './components/ExpenseForm';
import { Icon } from './components/Icon';
import { NeedsAnswer, SaveStatus } from './components/SaveStatus';
import { Backup } from './screens/Backup';
import { useTheme } from './theme';
import SwipeToast from './components/reactbits/SwipeToast';

const PAGES: { page: Exclude<Page, 'backup'>; href: string; label: string }[] = [
  { page: 'home', href: '#/', label: 'Home' },
  { page: 'expenses', href: '#/expenses', label: 'Expenses' },
  { page: 'plan', href: '#/plan', label: 'Plan' }
];

export function App({ signIn }: { signIn?: string }) {
  const store = useStore();
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const [sheet, setSheet] = useState<Expense | 'new' | null>(null);
  // Kept here so an unsaved plan survives a look at another page.
  const [draft, setDraft] = useState<Draft | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstPage = useRef(true);

  // Unsaved changes this browser will not keep would be lost with the page.
  const atRisk = !store.kept && store.pending.length > 0;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  useEffect(() => {
    document.title = `${PAGES.find(p => p.page === route.page)?.label ?? 'Backup'}, Family finance`;
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route.page]);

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
      <SaveStatus />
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
          <span>
            Signed in as <b>{PEOPLE[store.person]}</b>
          </span>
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
        {signIn && (
          <p className="alert" role="alert">
            You are signed out, so nothing new can be saved or shown.{' '}
            {store.pending.length > 0 && store.kept && 'Changes that are not saved yet stay on this device until you are back. '}
            <a href={signIn}>Sign in again</a>
          </p>
        )}
        {!store.kept && (
          <p className="alert" role="alert">
            This browser is not letting the site keep unsaved changes. Leave the page open until it says all changes are saved.
          </p>
        )}
        <NeedsAnswer />
        {route.page === 'home' && <Home onEdit={setSheet} />}
        {route.page === 'expenses' && (
          <Expenses key={`${route.fund}-${route.month}`} fund={route.fund} month={route.month} onEdit={setSheet} />
        )}
        {route.page === 'plan' && <Plan draft={draft} setDraft={setDraft} />}
        {route.page === 'backup' && <Backup onRestored={() => setDraft(null)} />}
        <footer className="note">
          <p>
            Both of you see and can change everything here. <a href="#/backup">Export and backup</a>.{' '}
            <a href={store.signOut}>Sign out</a>.
          </p>
        </footer>
      </main>

      {sheet && (
        <Dialog title={sheet === 'new' ? 'Add expense' : 'Edit expense'} onClose={() => setSheet(null)}>
          <ExpenseForm expense={sheet === 'new' ? undefined : sheet} onDone={() => setSheet(null)} focusAmount />
        </Dialog>
      )}

      {/* A message that something was changed would be wrong while the server has said no. */}
      {store.toast && !store.pending.some(p => p.status !== 'waiting') && (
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
