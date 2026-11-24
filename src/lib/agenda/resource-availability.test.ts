import { describe, expect, it } from 'vitest';
import { validateAvailability, validateResourceBlock } from './resource-availability';

describe('resource availability', () => {
  it('accepts separate daily windows and midnight as the final boundary', () => {
    expect(validateAvailability({ enabled: true, windows: [
      { weekday: 1, start: '09:00', end: '12:00' },
      { weekday: 1, start: '12:00', end: '24:00' },
    ] })).not.toBeNull();
  });
  it('rejects overlapping, invalid and overnight windows', () => {
    expect(validateAvailability({ enabled: true, windows: [{ weekday: 1, start: '09:00', end: '12:00' }, { weekday: 1, start: '11:00', end: '14:00' }] })).toBeNull();
    expect(validateAvailability({ enabled: true, windows: [{ weekday: 7, start: '09:00', end: '12:00' }] })).toBeNull();
    expect(validateAvailability({ enabled: true, windows: [{ weekday: 1, start: '22:00', end: '02:00' }] })).toBeNull();
  });
  it('requires unambiguous timestamp offsets for blocks', () => {
    expect(validateResourceBlock({ startsAt: '2030-01-07T09:00:00-03:00', endsAt: '2030-01-07T10:00:00-03:00', reason: ' almoço ' })).toEqual({ startsAt: '2030-01-07T12:00:00.000Z', endsAt: '2030-01-07T13:00:00.000Z', reason: 'almoço' });
    expect(validateResourceBlock({ startsAt: '2030-01-07T09:00', endsAt: '2030-01-07T10:00' })).toBeNull();
    expect(validateResourceBlock({ startsAt: '2030-02-31T09:00:00Z', endsAt: '2030-03-03T10:00:00Z' })).toBeNull();
    expect(validateResourceBlock({ startsAt: '2030-01-07T10:00:00Z', endsAt: '2030-01-07T09:00:00Z' })).toBeNull();
  });
});
