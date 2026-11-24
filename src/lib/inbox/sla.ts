import type { Conversation, SlaState } from '@/types';

const PAUSED_STATUSES = new Set(['waiting_customer', 'waiting_internal']);

export function getConversationSlaState(
  conversation: Pick<
    Conversation,
    | 'operational_status'
    | 'sla_paused_at'
    | 'first_response_at'
    | 'first_response_due_at'
    | 'first_response_warning_at'
    | 'next_response_due_at'
    | 'next_response_warning_at'
  >,
  now: number = Date.now(),
): SlaState | null {
  if (
    conversation.sla_paused_at ||
    (conversation.operational_status &&
      PAUSED_STATUSES.has(conversation.operational_status))
  ) {
    return 'paused';
  }

  const dueAt = conversation.first_response_at
    ? conversation.next_response_due_at
    : conversation.first_response_due_at
      ? conversation.first_response_due_at
      : conversation.next_response_due_at;
  const warningAt = conversation.first_response_at
    ? conversation.next_response_warning_at
    : conversation.first_response_warning_at ?? conversation.next_response_warning_at;

  if (!dueAt) return null;
  const dueTime = Date.parse(dueAt);
  if (!Number.isFinite(dueTime)) return null;
  if (dueTime <= now) return 'breached';

  const warningTime = warningAt ? Date.parse(warningAt) : Number.NaN;
  return Number.isFinite(warningTime) && warningTime <= now ? 'warning' : 'normal';
}

export function getSlaMinutesRemaining(
  conversation: Pick<
    Conversation,
    'first_response_at' | 'first_response_due_at' | 'next_response_due_at'
  >,
  now: number = Date.now(),
): number | null {
  const dueAt = conversation.first_response_at
    ? conversation.next_response_due_at
    : conversation.first_response_due_at
      ? conversation.first_response_due_at
      : conversation.next_response_due_at;
  if (!dueAt) return null;
  const dueTime = Date.parse(dueAt);
  if (!Number.isFinite(dueTime)) return null;
  return Math.ceil((dueTime - now) / 60_000);
}
