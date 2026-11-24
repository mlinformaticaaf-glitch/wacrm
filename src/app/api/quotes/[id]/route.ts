import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { readQuote, saveQuote } from '@/lib/quotes/server';
import { isUuid } from '@/lib/quotes/validation';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const ctx = await getCurrentAccount(); const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error:'Orçamento inválido.' },{ status:400 });
    const { data, error } = await readQuote(ctx,id);
    if (error) return NextResponse.json({ error:'Não foi possível carregar o orçamento.' },{ status:500 });
    if (!data) return NextResponse.json({ error:'Orçamento não encontrado.' },{ status:404 });
    return NextResponse.json({ quote:data });
  } catch (error) { return toErrorResponse(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const ctx = await requireRole('agent'); const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error:'Orçamento inválido.' },{ status:400 });
    return await saveQuote(ctx,request,id);
  } catch (error) { return toErrorResponse(error); }
}
