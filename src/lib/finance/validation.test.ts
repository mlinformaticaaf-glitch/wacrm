import { describe, expect, it } from 'vitest';
import { validateFinanceEntry } from './validation';

const validEntry = {
  contact_id: null,
  direction: 'income',
  description: 'Monthly support',
  category: 'Services',
  amount_minor: '12500',
  status: 'pending',
  due_at: '2026-12-01T10:00:00.000Z',
  paid_at: null,
  payment_method: null,
  notes: '',
};

describe('validateFinanceEntry', () => {
  it('accepts valid entries and clears paid date for pending entries', () => {
    expect(validateFinanceEntry({ ...validEntry, paid_at: '2026-11-01T10:00:00.000Z' })).toMatchObject({
      amount_minor: '12500',
      paid_at: null,
      notes: null,
    });
  });

  it('sets a paid timestamp when marking an entry paid', () => {
    expect(validateFinanceEntry({ ...validEntry, status: 'paid', paid_at: '2026-11-01T10:00:00.000Z' }))
      .toMatchObject({ status: 'paid', paid_at: '2026-11-01T10:00:00.000Z' });
  });

  it('rejects invalid amounts, status, and optional contact ids', () => {
    expect(validateFinanceEntry({ ...validEntry, amount_minor: '0' })).toBeNull();
    expect(validateFinanceEntry({ ...validEntry, status: 'overdue' })).toBeNull();
    expect(validateFinanceEntry({ ...validEntry, contact_id: 'not-a-uuid' })).toBeNull();
  });
});
