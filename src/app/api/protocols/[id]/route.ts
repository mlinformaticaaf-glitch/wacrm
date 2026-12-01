import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateProtocol } from '@/lib/protocols/validation';

type Context = { params: Promise<{ id: string }> };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: Context) {
  try {
    const { supabase, accountId } = await requireEnabledModule('documents_protocols', 'agent');
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'Protocolo inválido.' }, { status: 400 });
    const input = validateProtocol(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Dados do protocolo inválidos.' }, { status: 400 });

    const { data: current, error: currentError } = await supabase
      .from('protocols')
      .select('protocol_number')
      .eq('account_id', accountId)
      .eq('id', id)
      .maybeSingle();
    if (currentError) {
      console.error('[protocols] existing record lookup failed:', currentError);
      return NextResponse.json({ error: 'Não foi possível carregar o protocolo.' }, { status: 500 });
    }
    if (!current) return NextResponse.json({ error: 'Protocolo não encontrado.' }, { status: 404 });

    let protocolNumber = input.protocol_number ?? current.protocol_number;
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
      .update({
        ...input,
        protocol_number: protocolNumber,
        contact_name_snapshot: (contact.name?.trim() || contact.phone).slice(0, 160),
      })
      .eq('account_id', accountId)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) {
      console.error('[protocols] update failed:', error);
      if (error.code === '23505') {
        return NextResponse.json({ error: 'O número do protocolo já está em uso.' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Não foi possível salvar o protocolo.' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'Protocolo não encontrado.' }, { status: 404 });
    return NextResponse.json({ protocol: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}
