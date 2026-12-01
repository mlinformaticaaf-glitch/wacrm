import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateProtocol } from '@/lib/protocols/validation';
import { readProtocolSettings } from '@/lib/protocols/settings';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireEnabledModule('documents_protocols');
    const params = new URL(request.url).searchParams;
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '25');
    const status = params.get('status') ?? '';
    const search = params.get('search')?.trim() ?? '';
    if (
      !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100 ||
      (status && !['received', 'document_check', 'requirement_sent', 'waiting_customer', 'processing', 'ready_for_pickup', 'completed', 'archived', 'cancelled'].includes(status)) ||
      search.length > 160
    ) {
      return NextResponse.json({ error: 'Filtros inválidos.' }, { status: 400 });
    }

    let query = supabase
      .from('protocols')
      .select('*', { count: 'exact' })
      .eq('account_id', accountId);
    if (status) query = query.eq('status', status);
    if (search) query = query.ilike('act_type', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (error) {
      console.error('[protocols] list query failed:', error);
      return NextResponse.json({ error: 'Não foi possível carregar os protocolos.' }, { status: 500 });
    }
    return NextResponse.json({ protocols: data ?? [], total: count ?? 0, page, limit });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireEnabledModule('documents_protocols', 'agent');
    const input = validateProtocol(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Dados do protocolo inválidos.' }, { status: 400 });

    const { data: module, error: moduleError } = await supabase
      .from('workspace_modules')
      .select('settings')
      .eq('account_id', accountId)
      .eq('module_key', 'documents_protocols')
      .eq('status', 'enabled')
      .maybeSingle();
    if (moduleError) {
      console.error('[protocols] module settings lookup failed:', moduleError);
      return NextResponse.json({ error: 'Não foi possível carregar as configurações de protocolo.' }, { status: 500 });
    }
    if (!module) return NextResponse.json({ error: 'O módulo de documentos e protocolos está desativado.' }, { status: 403 });
    const settings = readProtocolSettings(module.settings);
    let protocolNumber = input.protocol_number;
    if (!protocolNumber) {
      const { data: sequence, error: sequenceError } = await supabase.rpc('reserve_protocol_number', {
        p_account_id: accountId,
      });
      if (sequenceError || sequence === null) {
        console.error('[protocols] number reservation failed:', sequenceError);
        return NextResponse.json({ error: 'Não foi possível gerar o número do protocolo.' }, { status: 500 });
      }
      protocolNumber = String(sequence);
    }
    const dueAt = input.due_at ?? (
      settings.defaultDeadlineDays > 0
        ? new Date(Date.now() + settings.defaultDeadlineDays * 24 * 60 * 60 * 1000).toISOString()
        : null
    );

    const { data: contact, error: contactError } = await supabase
      .from('contacts')
      .select('name,phone')
      .eq('account_id', accountId)
      .eq('id', input.contact_id)
      .maybeSingle();
    if (contactError) {
      console.error('[protocols] contact lookup failed:', contactError);
      return NextResponse.json({ error: 'Não foi possível validar o contato.' }, { status: 500 });
    }
    if (!contact) return NextResponse.json({ error: 'Contato não encontrado.' }, { status: 404 });

    if (input.conversation_id) {
      const { data: conversation, error: conversationError } = await supabase
        .from('conversations')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', input.contact_id)
        .eq('id', input.conversation_id)
        .maybeSingle();
      if (conversationError) {
        console.error('[protocols] conversation lookup failed:', conversationError);
        return NextResponse.json({ error: 'Não foi possível validar a conversa.' }, { status: 500 });
      }
      if (!conversation) return NextResponse.json({ error: 'Conversa não encontrada para este contato.' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('protocols')
      .insert({
        ...input,
        protocol_number: protocolNumber,
        due_at: dueAt,
        account_id: accountId,
        contact_name_snapshot: (contact.name?.trim() || contact.phone).slice(0, 160),
        created_by_user_id: userId,
      })
      .select()
      .single();
    if (error) {
      console.error('[protocols] create failed:', error);
      if (error.code === '23505') {
        return NextResponse.json({ error: 'O número do protocolo já está em uso.' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Não foi possível criar o protocolo.' }, { status: 500 });
    }
    return NextResponse.json({ protocol: data }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
