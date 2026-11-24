import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { readQuote } from '@/lib/quotes/server';
import { isUuid } from '@/lib/quotes/validation';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole('agent');
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: 'Orçamento inválido.' }, { status: 400 });
    const { data, error } = await ctx.supabase.rpc('duplicate_quote', { p_account: ctx.accountId, p_quote: id });
    if (error) {
      console.error('[quotes] duplicate failed', error.code);
      return NextResponse.json({ error: 'Não foi possível duplicar o orçamento.' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'Orçamento não encontrado.' }, { status: 404 });
    const result = await readQuote(ctx, data);
    if (result.error || !result.data) return NextResponse.json({ error: 'Orçamento duplicado, mas não foi possível recarregá-lo.' }, { status: 500 });
    return NextResponse.json({ quote: result.data }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
