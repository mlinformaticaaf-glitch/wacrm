import { describe, expect, it } from 'vitest';

import { getConversationSlaState, getSlaMinutesRemaining } from './sla';

const now = Date.parse('2026-03-10T12:00:00.000Z');

describe('conversation SLA state', () => {
  it('uses first-response deadlines until an agent has replied', () => {
    const conversation = {
      first_response_at: null,
      first_response_due_at: '2026-03-10T13:00:00.000Z',
      first_response_warning_at: '2026-03-10T12:48:00.000Z',
      next_response_due_at: '2026-03-10T11:00:00.000Z',
      next_response_warning_at: '2026-03-10T10:48:00.000Z',
      operational_status: 'pending' as const,
      sla_paused_at: null,
    };

    expect(getConversationSlaState(conversation, now)).toBe('normal');
    expect(getSlaMinutesRemaining(conversation, now)).toBe(60);
  });

  it('uses the next-response deadline after the first reply', () => {
    const conversation = {
      first_response_at: '2026-03-10T11:00:00.000Z',
      first_response_due_at: '2026-03-10T10:00:00.000Z',
      first_response_warning_at: '2026-03-10T09:48:00.000Z',
      next_response_due_at: '2026-03-10T12:30:00.000Z',
      next_response_warning_at: '2026-03-10T11:59:00.000Z',
      operational_status: 'open' as const,
      sla_paused_at: null,
    };

    expect(getConversationSlaState(conversation, now)).toBe('warning');
    expect(getSlaMinutesRemaining(conversation, now)).toBe(30);
  });

  it('reports paused, breached, and absent deadlines explicitly', () => {
    expect(
      getConversationSlaState({
        operational_status: 'waiting_customer',
        sla_paused_at: null,
        first_response_at: null,
        first_response_due_at: '2026-03-10T11:00:00.000Z',
        first_response_warning_at: null,
        next_response_due_at: null,
        next_response_warning_at: null,
      }, now),
    ).toBe('paused');
    expect(
      getConversationSlaState({
        operational_status: 'open',
        sla_paused_at: null,
        first_response_at: null,
        first_response_due_at: '2026-03-10T11:00:00.000Z',
        first_response_warning_at: null,
        next_response_due_at: null,
        next_response_warning_at: null,
      }, now),
    ).toBe('breached');
    expect(
      getConversationSlaState({
        operational_status: 'open',
        sla_paused_at: null,
        first_response_at: null,
        first_response_due_at: null,
        first_response_warning_at: null,
        next_response_due_at: null,
        next_response_warning_at: null,
      }, now),
    ).toBeNull();
  });
});
