import type { Expense, FinanceState, FundId, PersonId } from '../lib/types';
import { addMonths, daysInMonth, monthOf } from '../lib/dates';

/** Invented figures. No one's real money. */
type Row = [day: number, rupees: number, fund: FundId, note: string, paidBy: PersonId];

const J: PersonId = 'jinesh';
const K: PersonId = 'keerthi';

const TWO_MONTHS_AGO: Row[] = [
  [2, 5200, 'family', 'Groceries', K], [4, 2000, 'other', 'Petrol', J], [6, 1450, 'entertainment', 'Dinner out', J],
  [9, 3800, 'family', 'Medicine', K], [11, 4600, 'family', 'Groceries', J], [14, 3200, 'other', 'Clothes', K],
  [16, 5000, 'family', 'Parents', J], [18, 5750, 'entertainment', 'Weekend trip', K], [20, 4900, 'family', 'Groceries', K],
  [22, 2000, 'other', 'Petrol', J], [25, 5900, 'family', 'Birthday gift', J], [28, 4300, 'other', 'Kitchen mixer', K]
];
const LAST_MONTH: Row[] = [
  [1, 5400, 'family', 'Groceries', K], [3, 2000, 'other', 'Petrol', J], [5, 900, 'entertainment', 'Film tickets', K],
  [8, 5000, 'family', 'Parents', J], [10, 4850, 'family', 'Groceries', J], [12, 3500, 'emergency', 'Water pump repair', J],
  [13, 2100, 'family', 'Medicine', K], [15, 1600, 'entertainment', 'Dinner out', J], [17, 6200, 'other', 'Bike service', J],
  [19, 5100, 'family', 'Groceries', K], [21, 6000, 'entertainment', 'Family outing', K], [23, 2000, 'other', 'Petrol', J],
  [26, 8400, 'family', 'Wedding gift', K], [28, 3700, 'other', 'Clothes', K]
];
const THIS_MONTH: Row[] = [
  [1, 5350, 'family', 'Groceries', K], [3, 2000, 'other', 'Petrol', J], [5, 5000, 'family', 'Parents', J],
  [7, 1250, 'entertainment', 'Dinner out', J], [10, 1875.5, 'family', 'Medicine', K], [12, 4720, 'family', 'Groceries', J],
  [15, 2850, 'other', 'Curtains', K], [18, 5600, 'entertainment', 'Weekend trip', K], [21, 2000, 'other', 'Petrol', J],
  [23, 4980, 'family', 'Groceries', K], [25, 2600, 'entertainment', 'Christmas dinner', J], [27, 640, 'other', 'Haircut', J],
  [29, 1130, 'family', 'Fish and vegetables', K], [31, 420, 'family', 'Milk and bread', K]
];

export function sampleState(today: string): FinanceState {
  const month = monthOf(today);
  const first = addMonths(month, -2);
  const rows = (m: string, list: Row[], lastDay: number): Expense[] =>
    list.map(([day, rupees, fund, note, paidBy], i) => ({
      id: `sample-${m}-${i}`,
      amount: Math.round(rupees * 100),
      fund,
      note,
      paidBy,
      // Early in a month the sample is squeezed into the days so far, so nothing is in the future.
      date: `${m}-${String(Math.max(1, Math.ceil((day * lastDay) / 31))).padStart(2, '0')}`
    }));
  const prev = addMonths(month, -1);
  return {
    startMonth: first,
    startBalance: { emergency: 60_000_00, entertainment: 0, family: 0, other: 0 },
    plans: [
      {
        from: first,
        salaries: { jinesh: 60_000_00, keerthi: 55_000_00 },
        fixedCosts: [
          { id: 'rent', name: 'Rent', amount: 18_000_00, essential: true },
          { id: 'loan', name: 'Loan payment', amount: 12_000_00, essential: true },
          { id: 'power', name: 'Electricity, water, gas', amount: 3_500_00, essential: true },
          { id: 'phone', name: 'Phones and internet', amount: 1_500_00, essential: true }
        ],
        split: { mode: 'percent', percent: { emergency: 3000, entertainment: 1000, family: 4000, other: 2000 } },
        everydayEssentials: 20_000_00,
        targetMonths: 6
      }
    ],
    expenses: [
      ...rows(first, TWO_MONTHS_AGO, daysInMonth(first)),
      ...rows(prev, LAST_MONTH, daysInMonth(prev)),
      ...rows(month, THIS_MONTH, Number(today.slice(8)))
    ],
    moves: []
  };
}
