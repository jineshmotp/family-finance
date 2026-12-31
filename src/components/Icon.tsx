const PATHS = {
  home: 'M8 8a4 4 0 0 1 8 0M5 8h14v4H5zM6 12h12v4H6zM6 16h12v4H6z',
  expenses: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  plan: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  add: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  prev: 'M14 6l-6 6 6 6',
  next: 'M10 6l6 6-6 6',
  sun: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500z',
  emergency: 'M12 3l7.500 3v5.500c0 4.500-3 8-7.500 9.500c-4.500-1.500-7.500-5-7.500-9.500V6zM12 8.500v7M8.500 12h7',
  entertainment: 'M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM14 7.500v2M14 11v2M14 14.500v2',
  family: 'M4 11.500L12 4.500l8 7M6 10v9.500h12V10M12 17.500c-2-1.400-3-2.400-3-3.600a1.500 1.500 0 0 1 3-.4a1.500 1.500 0 0 1 3 .4c0 1.200-1 2.200-3 3.600z',
  other: 'M5 8h14l1 12H4zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500'
};

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A fund's colour tile. Always shown beside the fund's name or an expense note. */
export const FundTile = ({ fund }: { fund: 'emergency' | 'entertainment' | 'family' | 'other' }) => (
  <span className={`tile ${fund}`} aria-hidden="true">
    <Icon name={fund} />
  </span>
);
