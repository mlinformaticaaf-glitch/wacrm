import { NextResponse } from 'next/server';

import { requireRole, toErrorResponse } from '@/lib/auth/account';

const OPERATIONAL_STATUSES = new Set<string>([
  'pending',
  'open',
  'waiting_customer',
  'waiting_internal',
  'scheduled',
  'resolved',
  'closed',
]);
const PRIORITIES = new Set<string>(['low', 'normal', 'high', 'urgent']);

const CONVERSATION_COLUMNS =
  'id, account_id, operational_status, priority, sla_policy_id, first_response_due_at, first_response_warning_at, next_response_due_at, next_response_warning_at, first_response_at, next_action_at, next_action_type, next_action_description, resolution_reason, last_customer_message_at, last_agent_message_at, resolved_at, closed_at, sla_paused_at, assigned_agent_id, sector_id';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('viewer');
    const { id } = await params;
    const { data: conversation, error: conversationError } = await ctx.supabase
      .from('conversations')
      .select(CONVERSATION_COLUMNS)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle();

    if (conversationError) throw conversationError;
    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const [eventsResult, tasksResult, transfersResult, messagesResult] = await Promise.all([
      ctx.supabase
        .from('conversation_operational_events')
        .select('id, actor_type, actor_id, event_type, previous_value, new_value, created_at')
        .eq('account_id', ctx.accountId)
        .eq('conversation_id', id)
        .order('created_at', { ascending: false })
        .limit(50),
      ctx.supabase
        .from('tasks')
        .select('id, title, description, due_at, priority, assignee_user_id, status, completed_at, created_at')
        .eq('account_id', ctx.accountId)
        .eq('conversation_id', id)
        .order('due_at', { ascending: true })
        .limit(50),
      ctx.supabase
        .from('conversation_transfers')
        .select('id, from_sector_id, to_sector_id, from_agent_id, to_agent_id, transferred_by_user_id, note, created_at')
        .eq('account_id', ctx.accountId)
        .eq('conversation_id', id)
        .order('created_at', { ascending: false })
        .limit(30),
      ctx.supabase
        .from('messages')
        .select('id, sender_type, content_type, content_text, created_at')
        .eq('conversation_id', id)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (eventsResult.error || tasksResult.error || transfersResult.error || messagesResult.error) {
      throw eventsResult.error ?? tasksResult.error ?? transfersResult.error ?? messagesResult.error;
    }

    return NextResponse.json({
      conversation,
      events: eventsResult.data ?? [],
      tasks: tasksResult.data ?? [],
      transfers: transfersResult.data ?? [],
      messages: messagesResult.data ?? [],
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    const updates: Record<string, unknown> = {};

    if ('operational_status' in body) {
      if (
        typeof body.operational_status !== 'string' ||
        !OPERATIONAL_STATUSES.has(body.operational_status)
      ) {
        return NextResponse.json({ error: 'Invalid operational status' }, { status: 400 });
      }
      updates.operational_status = body.operational_status;
    }
    if ('priority' in body) {
      if (typeof body.priority !== 'string' || !PRIORITIES.has(body.priority)) {
        return NextResponse.json({ error: 'Invalid priority' }, { status: 400 });
      }
      updates.priority = body.priority;
    }
    if ('next_action_at' in body) {
      if (body.next_action_at !== null && typeof body.next_action_at !== 'string') {
        return NextResponse.json({ error: 'Invalid next action date' }, { status: 400 });
      }
      const parsed = body.next_action_at === null ? null : Date.parse(body.next_action_at);
      if (parsed !== null && !Number.isFinite(parsed)) {
        return NextResponse.json({ error: 'Invalid next action date' }, { status: 400 });
      }
      updates.next_action_at = parsed === null ? null : new Date(parsed).toISOString();
    }
    if ('next_action_type' in body) {
      const validTypes = new Set([
        'reply_customer', 'call_customer', 'send_quote', 'follow_up',
        'schedule', 'internal_task', 'check_payment', 'other',
      ]);
      if (body.next_action_type !== null &&
          (typeof body.next_action_type !== 'string' || !validTypes.has(body.next_action_type))) {
        return NextResponse.json({ error: 'Invalid next action type' }, { status: 400 });
      }
      updates.next_action_type = body.next_action_type;
    }
    if ('next_action_description' in body) {
      if (
        body.next_action_description !== null &&
        (typeof body.next_action_description !== 'string' || body.next_action_description.length > 240)
      ) {
        return NextResponse.json({ error: 'Invalid next action description' }, { status: 400 });
      }
      updates.next_action_description =
        typeof body.next_action_description === 'string'
          ? body.next_action_description.trim() || null
          : null;
    }
    if ('resolution_reason' in body) {
      if (
        body.resolution_reason !== null &&
        (typeof body.resolution_reason !== 'string' || body.resolution_reason.length > 500)
      ) {
        return NextResponse.json({ error: 'Invalid resolution reason' }, { status: 400 });
      }
      updates.resolution_reason =
        typeof body.resolution_reason === 'string'
          ? body.resolution_reason.trim() || null
          : null;
    }

    if (body.complete_next_action === true) {
      const { data: current, error: currentError } = await ctx.supabase
        .from('conversations')
        .select('next_action_at, next_action_type, next_action_description')
        .eq('id', id)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (currentError) throw currentError;
      if (!current) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
      if (!current.next_action_at && !current.next_action_type && !current.next_action_description) {
        return NextResponse.json({ error: 'No next action to complete' }, { status: 409 });
      }

      updates.next_action_at = null;
      updates.next_action_type = null;
      updates.next_action_description = null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No operational changes provided' }, { status: 400 });
    }

    const { data, error } = await ctx.supabase
      .from('conversations')
      .update(updates)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select(CONVERSATION_COLUMNS)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    return NextResponse.json({ conversation: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}
