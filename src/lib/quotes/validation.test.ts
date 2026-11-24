import { describe, expect, it } from 'vitest';
import { validateQuote } from './validation';
const id = '4bd4862c-9ed7-4790-b127-2e38f8047d9a';
const valid = { contact_id:id, conversation_id:null, deal_id:null, notes:null, valid_until:null, items:[{ catalog_item_id:id, quantity:'1.250', unit_price_minor:'1999', discount_minor:'1' }] };
describe('quote input validation', () => {
  it('accepts decimal quantities and integer cent strings', () => expect(validateQuote(valid)).not.toBeNull());
  it('rejects float prices, zero quantities and invalid dates', () => {
    expect(validateQuote({ ...valid, items:[{ ...valid.items[0],unit_price_minor:19.99 }] })).toBeNull();
    expect(validateQuote({ ...valid, items:[{ ...valid.items[0],quantity:'0.000' }] })).toBeNull();
    expect(validateQuote({ ...valid, valid_until:'2026-02-30' })).toBeNull();
  });
});
