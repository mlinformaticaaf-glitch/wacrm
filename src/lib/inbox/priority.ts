import type { Conversation, ConversationStatus } from '@/types';
import { getConversationSlaState } from '@/lib/inbox/sla';

export type InboxFilter =
  | ConversationStatus
  | 'active'
  | 'all'
  | 'unread'
  | 'mine'
  | 'waiting'
  | 'unassigned'
  | 'sla-risk'
  | 'overdue'
  | 'waiting-customer'
  | 'no-next-action';

const STATUS_PRIORITY = { pending: 0, open: 1, closed: 2 };

export function prioritizeConversations(
  conversations: Conversation[],
  filter: InboxFilter,
  userId?: string,
  now: number = Date.now(),
): Conversation[] {
  return conversations.filter((conversation) => {
    if (filter === 'all') return true;
    if (filter === 'closed') return conversation.status === 'closed';
    if (conversation.status === 'closed') return false;
    if (filter === 'active') return true;
    if (filter === 'unread') return conversation.unread_count > 0;
    if (filter === 'mine') return !!userId && conversation.assigned_agent_id === userId;
    if (filter === 'waiting' || filter === 'unassigned') return !conversation.assigned_agent_id;
    if (filter === 'waiting-customer') {
      return conversation.operational_status === 'waiting_customer';
    }
    if (filter === 'no-next-action') {
      return (
        !['resolved', 'closed'].includes(conversation.operational_status ?? '') &&
        !conversation.next_action_at
      );
    }
    if (filter === 'sla-risk') {
      const state = getConversationSlaState(conversation, now);
      return state === 'warning' || state === 'breached';
    }
    if (filter === 'overdue') {
      const slaState = getConversationSlaState(conversation, now);
      const nextActionTime = conversation.next_action_at
        ? Date.parse(conversation.next_action_at)
        : Number.NaN;
      return (
        slaState === 'breached' ||
        (Number.isFinite(nextActionTime) && nextActionTime < now)
      );
    }
    return conversation.status === filter;
  }).sort((a, b) => {
    const status = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (status) return status;
    const unread = Number(b.unread_count > 0) - Number(a.unread_count > 0);
    if (unread) return unread;
    const timestamp = (conversation: Conversation) =>
      Date.parse(conversation.last_message_at || conversation.created_at) || 0;
    return timestamp(b) - timestamp(a);
  });
}
