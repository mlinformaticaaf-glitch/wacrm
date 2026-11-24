import { NextResponse } from 'next/server';
import type { AccountContext } from '@/lib/auth/account';
import { validateQuote } from './validation';

export async function readQuote(ctx: AccountContext, id: string) {
  return ctx.supabase.from('quotes').select('*, items:quote_items(*)').eq('account_id',ctx.accountId).eq('id',id).maybeSingle();
}
export async function saveQuote(ctx: AccountContext, request: Request, id: string | null) {
  const input = validateQuote(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: 'Dados do orçamento inválidos.' }, { status: 400 });
  const { data, error } = await ctx.supabase.rpc('save_quote', { p_account: ctx.accountId, p_quote: id, p_contact: input.contact_id, p_conversation: input.conversation_id, p_deal: input.deal_id, p_notes: input.notes, p_valid_until: input.valid_until, p_items: input.items });
  if (error) {
    if (['22023','22007','22P02','23514'].includes(error.code)) return NextResponse.json({ error: 'Orçamento inválido, itens indisponíveis ou vínculos inconsistentes.' }, { status: 400 });
    console.error('[quotes] save failed',error.code);
    return NextResponse.json({ error: 'Não foi possível salvar o orçamento.' }, { status: 500 });
  }
  const result = await readQuote(ctx,data);
  if (result.error || !result.data) return NextResponse.json({ error: 'Orçamento salvo, mas não foi possível recarregá-lo.' }, { status: 500 });
  return NextResponse.json({ quote: result.data }, { status: id ? 200 : 201 });
}
