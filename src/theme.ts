import { useState } from 'react';

type Theme = 'light' | 'dark';

/** Follows the device until the person picks a theme. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    const picked = document.documentElement.dataset.theme;
    if (picked === 'light' || picked === 'dark') return picked;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('family-finance:theme', next);
    } catch {
      // The theme still changes for this visit.
    }
    setTheme(next);
  };
  return [theme, toggle];
}
