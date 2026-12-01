import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateServiceOrder } from '@/lib/service-orders/validation';
import { readServiceOrderSettings } from '@/lib/service-orders/settings';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireEnabledModule('service_orders');
    const params = new URL(request.url).searchParams;
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '25');
    const status = params.get('status') ?? '';
    const search = params.get('search')?.trim() ?? '';
    if (
      !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100 ||
      (status && !['received', 'diagnosing', 'awaiting_approval', 'waiting_parts', 'in_repair', 'ready_for_pickup', 'delivered', 'cancelled'].includes(status)) ||
      search.length > 160
    ) {
      return NextResponse.json({ error: 'Filtros inválidos.' }, { status: 400 });
    }

    let query = supabase
      .from('service_orders')
      .select('*', { count: 'exact' })
      .eq('account_id', accountId);
    if (status) query = query.eq('status', status);
    if (search) query = query.ilike('equipment', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (error) {
      console.error('[service-orders] list query failed:', error);
      return NextResponse.json({ error: 'Não foi possível carregar as ordens de serviço.' }, { status: 500 });
    }
    return NextResponse.json({ orders: data ?? [], total: count ?? 0, page, limit });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireEnabledModule('service_orders', 'agent');
    const input = validateServiceOrder(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Dados da ordem de serviço inválidos.' }, { status: 400 });

    const { data: module, error: moduleError } = await supabase
      .from('workspace_modules')
      .select('settings')
      .eq('account_id', accountId)
      .eq('module_key', 'service_orders')
      .eq('status', 'enabled')
      .maybeSingle();
    if (moduleError) {
      console.error('[service-orders] module settings lookup failed:', moduleError);
      return NextResponse.json({ error: 'Não foi possível carregar as configurações de OS.' }, { status: 500 });
    }
    if (!module) return NextResponse.json({ error: 'O módulo de ordens de serviço está desativado.' }, { status: 403 });
    const settings = readServiceOrderSettings(module.settings);

    const { data: contact, error: contactError } = await supabase
      .from('contacts')
      .select('name,phone')
      .eq('account_id', accountId)
      .eq('id', input.contact_id)
      .maybeSingle();
    if (contactError) {
      console.error('[service-orders] contact lookup failed:', contactError);
      return NextResponse.json({ error: 'Não foi possível validar o contato.' }, { status: 500 });
    }
    if (!contact) return NextResponse.json({ error: 'Contato não encontrado.' }, { status: 404 });

    if (input.owner_user_id) {
      const { data: owner, error: ownerError } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('account_id', accountId)
        .eq('user_id', input.owner_user_id)
        .maybeSingle();
      if (ownerError) {
        console.error('[service-orders] owner lookup failed:', ownerError);
        return NextResponse.json({ error: 'Não foi possível validar o responsável.' }, { status: 500 });
      }
      if (!owner) return NextResponse.json({ error: 'Responsável não encontrado nesta empresa.' }, { status: 400 });
    }

    if (input.conversation_id) {
      const { data: conversation, error: conversationError } = await supabase
        .from('conversations')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', input.contact_id)
        .eq('id', input.conversation_id)
        .maybeSingle();
      if (conversationError) {
        console.error('[service-orders] conversation lookup failed:', conversationError);
        return NextResponse.json({ error: 'Não foi possível validar a conversa.' }, { status: 500 });
      }
      if (!conversation) return NextResponse.json({ error: 'Conversa não encontrada para este contato.' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('service_orders')
      .insert({
        ...input,
        account_id: accountId,
        contact_name_snapshot: (contact.name?.trim() || contact.phone).slice(0, 160),
        created_by_user_id: userId,
        warranty_days: settings.warrantyDays,
        warranty_terms: settings.warrantyTerms,
        checklist: settings.defaultChecklist.map((title) => ({ title, completed: false })),
      })
      .select()
      .single();
    if (error) {
      console.error('[service-orders] create failed:', error);
      return NextResponse.json({ error: 'Não foi possível criar a ordem de serviço.' }, { status: 500 });
    }
    return NextResponse.json({ order: data }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
