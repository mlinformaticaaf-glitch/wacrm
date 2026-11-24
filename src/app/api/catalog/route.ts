import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { validateCatalogItem } from '@/lib/catalog/validation';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount();
    const params = new URL(request.url).searchParams;
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '25');
    const type = params.get('type');
    const active = params.get('active');
    const sort = params.get('sort') ?? 'name';
    const search = params.get('search')?.trim() ?? '';
    const category = params.get('category')?.trim() ?? '';
    if (!Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100 ||
        (type && !['product', 'service'].includes(type)) || (active && !['true', 'false'].includes(active)) ||
        !['name', 'created_at', 'price_minor'].includes(sort) || search.length > 160 || category.length > 120) {
      return NextResponse.json({ error: 'Filtros inválidos.' }, { status: 400 });
    }
    let query = supabase.from('catalog_items').select('*', { count: 'exact' }).eq('account_id', accountId);
    if (type) query = query.eq('item_type', type);
    if (active) query = query.eq('active', active === 'true');
    if (category) query = query.eq('category', category);
    if (search) query = query.ilike('name', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
    const { data, count, error } = await query.order(sort, { ascending: params.get('direction') !== 'desc' }).order('id').range((page - 1) * limit, page * limit - 1);
    if (error) return NextResponse.json({ error: 'Não foi possível carregar o catálogo.' }, { status: 500 });
    return NextResponse.json({ items: data ?? [], total: count ?? 0, page, limit });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const item = validateCatalogItem(await request.json().catch(() => null));
    if (!item) return NextResponse.json({ error: 'Dados do item inválidos.' }, { status: 400 });
    const { data, error } = await supabase.from('catalog_items').insert({ ...item, currency: 'BRL', account_id: accountId }).select().single();
    if (error) return NextResponse.json({ error: 'Não foi possível salvar o item.' }, { status: 500 });
    return NextResponse.json({ item: data }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
