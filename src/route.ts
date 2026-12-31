import { useSyncExternalStore } from 'react';
import type { FundId } from './lib/types';
import { FUND_IDS } from './data/funds';

export type Page = 'home' | 'expenses' | 'plan' | 'start' | 'backup';
export interface Route {
  page: Page;
  fund?: FundId;
  month?: string;
}

const subscribe = (run: () => void) => {
  window.addEventListener('hashchange', run);
  return () => window.removeEventListener('hashchange', run);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [path, query] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const fund = FUND_IDS.find(id => id === params.get('fund'));
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : undefined;
  return { page: path === 'expenses' || path === 'plan' || path === 'start' || (!__SAMPLE_SITE__ && path === 'backup') ? path : 'home', fund, month };
}
