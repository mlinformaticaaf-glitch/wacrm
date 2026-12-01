import { describe, expect, it } from 'vitest';
import { DEFAULT_SERVICE_ORDER_SETTINGS, readServiceOrderSettings, validateServiceOrderSettings } from './settings';

describe('service order settings', () => {
  it('accepts valid warranty, checklist, and status labels', () => {
    expect(validateServiceOrderSettings({
      warrantyDays: 90,
      warrantyTerms: 'Warranty applies to the repair.',
      defaultChecklist: ['Take photos', 'Test the equipment'],
      statusLabels: { received: 'Received for service' },
    })).toEqual({
      warrantyDays: 90,
      warrantyTerms: 'Warranty applies to the repair.',
      defaultChecklist: ['Take photos', 'Test the equipment'],
      statusLabels: { received: 'Received for service' },
    });
  });

  it('rejects invalid warranty values, checklist entries, and status keys', () => {
    const valid = {
      warrantyDays: 0,
      warrantyTerms: '',
      defaultChecklist: [],
      statusLabels: {},
    };
    expect(validateServiceOrderSettings({ ...valid, warrantyDays: 3651 })).toBeNull();
    expect(validateServiceOrderSettings({ ...valid, defaultChecklist: ['Photos', ' photos '] })).toBeNull();
    expect(validateServiceOrderSettings({ ...valid, statusLabels: { unknown: 'Other' } })).toBeNull();
  });

  it('provides defaults when module settings are empty', () => {
    expect(readServiceOrderSettings({})).toEqual(DEFAULT_SERVICE_ORDER_SETTINGS);
  });
});
