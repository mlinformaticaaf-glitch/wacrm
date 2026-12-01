import { describe, expect, it } from 'vitest';
import { DEFAULT_PROTOCOL_SETTINGS, readProtocolSettings, validateProtocolSettings } from './settings';

describe('protocol settings', () => {
  it('accepts and normalizes configured protocol types', () => {
    expect(validateProtocolSettings({
      protocolTypes: [' Certidão ', 'Registro'],
      defaultDeadlineDays: 14,
      numberingPrefix: 'CART-',
    })).toEqual({
      protocolTypes: ['Certidão', 'Registro'],
      defaultDeadlineDays: 14,
      numberingPrefix: 'CART-',
    });
  });

  it('rejects duplicate types, invalid prefixes, and out-of-range deadlines', () => {
    expect(validateProtocolSettings({
      protocolTypes: ['Registro', ' registro '],
      defaultDeadlineDays: 7,
      numberingPrefix: 'PROT-',
    })).toBeNull();
    expect(validateProtocolSettings({
      protocolTypes: [],
      defaultDeadlineDays: -1,
      numberingPrefix: 'PROT-',
    })).toBeNull();
    expect(validateProtocolSettings({
      protocolTypes: [],
      defaultDeadlineDays: 7,
      numberingPrefix: 'PROT/2026',
    })).toBeNull();
  });

  it('falls back to defaults for invalid persisted data', () => {
    expect(readProtocolSettings({})).toEqual(DEFAULT_PROTOCOL_SETTINGS);
  });
});
