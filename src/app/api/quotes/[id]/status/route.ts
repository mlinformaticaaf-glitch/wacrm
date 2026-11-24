import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { isUuid, quoteStatuses } from '@/lib/quotes/validation';
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole('agent'); const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!isUuid(id) || typeof body?.status !== 'string' || !(quoteStatuses as readonly string[]).includes(body.status)) return NextResponse.json({ error:'Estado inválido.' },{ status:400 });
    const { data, error } = await ctx.supabase.rpc('set_quote_status',{ p_account:ctx.accountId,p_quote:id,p_status:body.status });
    if (error) return NextResponse.json({ error:'Não foi possível atualizar o orçamento.' },{ status:500 });
    if (!data) return NextResponse.json({ error:'Transição não permitida ou orçamento inexistente.' },{ status:409 });
    return NextResponse.json({ success:true });
  } catch (error) { return toErrorResponse(error); }
}
