import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { validateCatalogItem } from '@/lib/catalog/validation';

type Context = { params: Promise<{ id: string }> };

// Full replacement of the editable fields; inactive items remain available
// to historical references and are never deleted through this API.
export async function PATCH(request: Request, context: Context) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: 'Item inválido.' }, { status: 400 });
    const item = validateCatalogItem(await request.json().catch(() => null));
    if (!item) return NextResponse.json({ error: 'Dados do item inválidos.' }, { status: 400 });
    const { data, error } = await supabase.from('catalog_items').update(item).eq('account_id', accountId).eq('id', id).select().maybeSingle();
    if (error) return NextResponse.json({ error: 'Não foi possível salvar o item.' }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Item não encontrado.' }, { status: 404 });
    return NextResponse.json({ item: data });
  } catch (error) { return toErrorResponse(error); }
}
