import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateFinanceEntry } from '@/lib/finance/validation';

const FINANCE_STATUSES = ['pending', 'paid', 'cancelled'];
const FINANCE_DIRECTIONS = ['income', 'expense'];

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireEnabledModule('finance');
    const params = new URL(request.url).searchParams;
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '25');
    const status = params.get('status') ?? '';
    const direction = params.get('direction') ?? '';
    const search = params.get('search')?.trim() ?? '';
    if (
      !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100 ||
      (status && !FINANCE_STATUSES.includes(status)) ||
      (direction && !FINANCE_DIRECTIONS.includes(direction)) ||
      search.length > 160
    ) {
      return NextResponse.json({ error: 'Filtros inválidos.' }, { status: 400 });
    }

    let query = supabase.from('finance_entries').select('*', { count: 'exact' }).eq('account_id', accountId);
    if (status) query = query.eq('status', status);
    if (direction) query = query.eq('direction', direction);
    if (search) query = query.ilike('description', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
    const { data, count, error } = await query
      .order('due_at', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (error) {
      console.error('[finance] list query failed:', error);
      return NextResponse.json({ error: 'Não foi possível carregar os lançamentos.' }, { status: 500 });
    }
    return NextResponse.json({ entries: data ?? [], total: count ?? 0, page, limit });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireEnabledModule('finance', 'agent');
    const input = validateFinanceEntry(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Dados financeiros inválidos.' }, { status: 400 });

    let contactName: string | null = null;
    if (input.contact_id) {
      const { data: contact, error } = await supabase
        .from('contacts')
        .select('name,phone')
        .eq('account_id', accountId)
        .eq('id', input.contact_id)
        .maybeSingle();
      if (error) {
        console.error('[finance] contact lookup failed:', error);
        return NextResponse.json({ error: 'Não foi possível validar o contato.' }, { status: 500 });
      }
      if (!contact) return NextResponse.json({ error: 'Contato não encontrado.' }, { status: 404 });
      contactName = (contact.name?.trim() || contact.phone).slice(0, 160);
    }

    const { data, error } = await supabase.from('finance_entries').insert({
      ...input,
      account_id: accountId,
      contact_name_snapshot: contactName,
      created_by_user_id: userId,
    }).select().single();
    if (error) {
      console.error('[finance] create failed:', error);
      return NextResponse.json({ error: 'Não foi possível criar o lançamento.' }, { status: 500 });
    }
    return NextResponse.json({ entry: data }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
