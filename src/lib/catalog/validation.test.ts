import { describe, expect, it } from 'vitest';
import { parseMinorUnits, validateCatalogItem } from './validation';

describe('catalog validation', () => {
  it('parses decimal amounts exactly and rejects imprecise inputs', () => {
    expect(parseMinorUnits('0.29')).toBe('29');
    expect(parseMinorUnits('1234,5')).toBe('123450');
    expect(parseMinorUnits('1.999')).toBeNull();
    expect(parseMinorUnits(1.2)).toBeNull();
    expect(parseMinorUnits('-1')).toBeNull();
  });
  const item = { item_type: 'product', name: 'Peça', unit: 'unit', price: '12.50', active: true, stock_tracked: false, stock_quantity: '0', stock_minimum: '0' };
  it('ignores client-supplied account and identity', () => {
    expect(validateCatalogItem({ ...item, account_id: 'other', id: 'other' })).toMatchObject({ price_minor: '1250', name: 'Peça' });
    expect(validateCatalogItem({ ...item, account_id: 'other' })).not.toHaveProperty('account_id');
  });
  it('rejects invalid stock and service product-only fields', () => {
    expect(validateCatalogItem({ ...item, stock_quantity: '-1' })).toBeNull();
    expect(validateCatalogItem({ ...item, item_type: 'service', sku: '123' })).toBeNull();
  });
});
