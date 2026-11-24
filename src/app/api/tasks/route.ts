import { NextResponse } from 'next/server';

import { requireRole, toErrorResponse } from '@/lib/auth/account';

const TASK_PRIORITIES = new Set<string>(['low', 'normal', 'high', 'urgent']);

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = (await request.json()) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : null;
    const dueAt = typeof body.due_at === 'string' ? Date.parse(body.due_at) : Number.NaN;
    const conversationId = typeof body.conversation_id === 'string' ? body.conversation_id : null;
    let contactId = typeof body.contact_id === 'string' ? body.contact_id : null;
    const assigneeId = typeof body.assignee_user_id === 'string' ? body.assignee_user_id : null;
    const priority = typeof body.priority === 'string' ? body.priority : 'normal';

    if (title.length < 1 || title.length > 200) {
      return NextResponse.json({ error: 'Task title must be between 1 and 200 characters' }, { status: 400 });
    }
    if (description && description.length > 2000) {
      return NextResponse.json({ error: 'Task description is too long' }, { status: 400 });
    }
    if (!Number.isFinite(dueAt)) {
      return NextResponse.json({ error: 'A valid task due date is required' }, { status: 400 });
    }
    if (!TASK_PRIORITIES.has(priority)) {
      return NextResponse.json({ error: 'Invalid task priority' }, { status: 400 });
    }

    if (conversationId) {
      const { data: conversation, error } = await ctx.supabase
        .from('conversations')
        .select('id, contact_id')
        .eq('id', conversationId)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (error) throw error;
      if (!conversation) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
      if (contactId && contactId !== conversation.contact_id) {
        return NextResponse.json({ error: 'Contact does not match conversation' }, { status: 400 });
      }
      contactId = conversation.contact_id;
    }

    if (contactId) {
      const { data, error } = await ctx.supabase
        .from('contacts')
        .select('id')
        .eq('id', contactId)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    if (assigneeId) {
      const { data, error } = await ctx.supabase
        .from('profiles')
        .select('user_id')
        .eq('user_id', assigneeId)
        .eq('account_id', ctx.accountId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: 'Assignee not found' }, { status: 400 });
    }

    const { data, error } = await ctx.supabase
      .from('tasks')
      .insert({
        account_id: ctx.accountId,
        contact_id: contactId,
        conversation_id: conversationId,
        title,
        description,
        due_at: new Date(dueAt).toISOString(),
        priority,
        assignee_user_id: assigneeId,
        created_by_user_id: ctx.userId,
      })
      .select('id, title, description, due_at, priority, assignee_user_id, status, completed_at, created_at')
      .single();

    if (error) throw error;
    return NextResponse.json({ task: data }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
