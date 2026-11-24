import { describe, expect, it } from 'vitest';
import {
  BUSINESS_MODULES,
  MODULE_KEYS,
  legacyModulesFromKeys,
  moduleForPath,
  moduleKeysFromLegacy,
  suggestedModules,
  validateBusinessModules,
  validateModuleKeys,
} from './business-modules';
import { BUSINESS_SEGMENTS, businessNavigationLabel } from './business-settings';
describe('business modules', () => {
  it('accepts known unique modules and an empty selection', () => {
    expect(validateBusinessModules([...BUSINESS_MODULES])).toEqual(BUSINESS_MODULES);
    expect(validateBusinessModules([])).toEqual([]);
  });
  it('rejects unknown keys, duplicates and missing contacts dependencies', () => {
    expect(validateBusinessModules(['unknown'])).toBeNull();
    expect(validateBusinessModules(['agenda', 'agenda'])).toBeNull();
    expect(validateBusinessModules(['agenda'])).toBeNull();
    expect(validateBusinessModules(['inbox'])).toBeNull();
    expect(validateBusinessModules(['contacts', 'agenda'])).toEqual(['contacts', 'agenda']);
  });
  it('maps existing routes to independently configurable modules', () => {
    expect(moduleForPath('/flows')).toBe('flows');
    expect(moduleForPath('/automations')).toBe('advanced_automations');
    expect(moduleForPath('/agents')).toBe('ai_agents');
    expect(moduleForPath('/contacts')).toBeUndefined();
    expect(moduleForPath('/dashboard')).toBeUndefined();
  });
  it('validates module keys and preserves legacy settings mappings', () => {
    expect(validateModuleKeys([...MODULE_KEYS])).toEqual(MODULE_KEYS);
    expect(validateModuleKeys(['future_module'])).toEqual(['future_module']);
    expect(validateModuleKeys(['invalid-key'])).toBeNull();
    expect(validateModuleKeys(['sales', 'sales'])).toBeNull();
    const modules = moduleKeysFromLegacy(['contacts', 'pipelines', 'catalog']);
    expect(modules).toContain('sales');
    expect(modules).toContain('catalog');
    expect(modules).toContain('flows');
    expect(legacyModulesFromKeys(modules)).toContain('pipelines');
  });
  it('suggests valid independent module sets for every segment', () => {
    for (const segment of BUSINESS_SEGMENTS) {
      const suggestion = suggestedModules(segment);
      expect(validateBusinessModules(suggestion)).toEqual(suggestion);
      suggestion.length = 0;
      expect(suggestedModules(segment).length).toBeGreaterThan(0);
    }
    expect(suggestedModules('clinic')).toContain('agenda');
  });
  it('changes the contact label for clinics without changing other labels', () => {
    expect(businessNavigationLabel('clinic', 'contacts')).toBe('patients');
    expect(businessNavigationLabel('retail', 'contacts')).toBe('contacts');
    expect(businessNavigationLabel('clinic', 'agenda')).toBe('agenda');
  });
});
