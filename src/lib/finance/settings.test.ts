import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_SETTINGS, readFinanceSettings, validateFinanceSettings } from './settings';

describe('finance settings', () => {
  it('accepts and trims configured options', () => {
    expect(validateFinanceSettings({
      incomeCategories: ['  Vendas  '],
      expenseCategories: [],
      paymentMethods: [' Pix '],
    })).toEqual({
      incomeCategories: ['Vendas'],
      expenseCategories: [],
      paymentMethods: ['Pix'],
    });
  });

  it('rejects duplicate, oversized, and non-string options', () => {
    expect(validateFinanceSettings({
      incomeCategories: ['Pix', ' pix '],
      expenseCategories: [],
      paymentMethods: [],
    })).toBeNull();
    expect(validateFinanceSettings({
      incomeCategories: ['x'.repeat(81)],
      expenseCategories: [],
      paymentMethods: [],
    })).toBeNull();
    expect(validateFinanceSettings({
      incomeCategories: [1],
      expenseCategories: [],
      paymentMethods: [],
    })).toBeNull();
  });

  it('uses the defaults when stored module settings are not valid', () => {
    expect(readFinanceSettings({})).toEqual(DEFAULT_FINANCE_SETTINGS);
  });
});
