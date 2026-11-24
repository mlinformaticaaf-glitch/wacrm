import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { isUuid } from '@/lib/quotes/validation';
import { saveQuote } from '@/lib/quotes/server';

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const conversation = new URL(request.url).searchParams.get('conversation_id');
    if (conversation && !isUuid(conversation)) return NextResponse.json({ error: 'Conversa inválida.' }, { status: 400 });
    let query = ctx.supabase.from('quotes').select('*, items:quote_items(*)').eq('account_id',ctx.accountId).order('created_at',{ ascending:false }).limit(100);
    if (conversation) query = query.eq('conversation_id',conversation);
    const { data, error } = await query;
    if (error) return NextResponse.json({ error: 'Não foi possível carregar os orçamentos.' }, { status: 500 });
    return NextResponse.json({ quotes: data ?? [] });
  } catch (error) { return toErrorResponse(error); }
}
export async function POST(request: Request) {
  try { return await saveQuote(await requireRole('agent'),request,null); } catch (error) { return toErrorResponse(error); }
}
