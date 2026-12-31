import type { FundId, PersonId } from '../lib/types';

export const FUND_IDS: FundId[] = ['emergency', 'entertainment', 'family', 'other'];

export const FUNDS: Record<FundId, { name: string; hint: string }> = {
  emergency: { name: 'Emergency', hint: 'Hospital, urgent repairs, loss of income' },
  entertainment: { name: 'Entertainment', hint: 'Eating out, films, trips' },
  family: { name: 'Family', hint: 'Groceries, medicine, parents, gifts' },
  other: { name: 'Other expenses', hint: 'Fuel, clothes, household items' }
};

/** Funds meant for spending. Emergency is for saving. */
export const SPENDING_FUNDS: FundId[] = ['entertainment', 'family', 'other'];

export const PERSON_IDS: PersonId[] = ['jinesh', 'keerthi'];
export const PEOPLE: Record<PersonId, string> = { jinesh: 'Jinesh', keerthi: 'Keerthi' };
