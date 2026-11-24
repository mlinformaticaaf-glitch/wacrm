import { describe, expect, it } from 'vitest';
import { isBrlDeal, sumBrlDeals } from './deal-totals';

describe('BRL deal totals', () => {
  it('sums only explicitly BRL values without relabeling historical currencies', () => {
    const deals = [{ currency: 'BRL', value: 10.25 }, { currency: 'USD', value: 100 }, { currency: null, value: 200 }, { value: 300 }];
    expect(sumBrlDeals(deals)).toBe(10.25);
    expect(deals.filter(isBrlDeal)).toHaveLength(1);
  });
  it('treats missing or null currency as unknown, not BRL', () => {
    expect(isBrlDeal({})).toBe(false);
    expect(isBrlDeal({ currency: null })).toBe(false);
  });
});
