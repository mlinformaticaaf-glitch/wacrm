import { describe, expect, it } from 'vitest';
import { validateBusinessSettings } from './business-settings';

describe('business settings validation', () => {
  const valid = { segment: 'clinic', timezone: 'America/Sao_Paulo' };
  it('accepts a supported segment and trims optional fields', () => {
    expect(validateBusinessSettings({ ...valid, legal_name: ' Clínica ' })).toMatchObject({ legal_name: 'Clínica' });
  });
  it('rejects invalid segments, timezones, email and oversized fields', () => {
    expect(validateBusinessSettings({ ...valid, segment: 'unknown' })).toBeNull();
    expect(validateBusinessSettings({ ...valid, timezone: 'invalid' })).toBeNull();
    expect(validateBusinessSettings({ ...valid, email: 'invalid' })).toBeNull();
    expect(validateBusinessSettings({ ...valid, phone: '1'.repeat(41) })).toBeNull();
  });
  it('does not accept an account id from the caller', () => {
    expect(validateBusinessSettings({ ...valid, account_id: 'other' })).not.toHaveProperty('account_id');
  });
});
