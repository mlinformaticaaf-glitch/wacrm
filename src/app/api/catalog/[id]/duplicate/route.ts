import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: 'Item inválido.' }, { status: 400 });
    const { data: original, error: readError } = await supabase.from('catalog_items')
      .select('item_type,name,description,category,internal_code,sku,barcode,unit,currency,price_minor,cost_minor,stock_tracked,stock_quantity,stock_minimum,duration_minutes,image_url,active')
      .eq('account_id', accountId).eq('id', id).maybeSingle();
    if (readError) return NextResponse.json({ error: 'Não foi possível carregar o item.' }, { status: 500 });
    if (!original) return NextResponse.json({ error: 'Item não encontrado.' }, { status: 404 });
    if (original.currency !== 'BRL') return NextResponse.json({ error: 'Itens em outra moeda não podem ser duplicados. Cadastre um novo item em reais.' }, { status: 400 });
    const { data, error } = await supabase.from('catalog_items').insert({ ...original, account_id: accountId, stock_quantity: 0 }).select().single();
    if (error) return NextResponse.json({ error: 'Não foi possível duplicar o item.' }, { status: 500 });
    return NextResponse.json({ item: data }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
