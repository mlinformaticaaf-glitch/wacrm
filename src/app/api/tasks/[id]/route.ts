import { NextResponse } from 'next/server';

import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    if (body.status !== 'completed' && body.status !== 'cancelled') {
      return NextResponse.json({ error: 'Invalid task status' }, { status: 400 });
    }

    const { data, error } = await ctx.supabase
      .from('tasks')
      .update({
        status: body.status,
        completed_at: body.status === 'completed' ? new Date().toISOString() : null,
      })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('id, status, completed_at')
      .maybeSingle();

    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    return NextResponse.json({ task: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}
