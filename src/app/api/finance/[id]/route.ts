import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateFinanceEntry } from '@/lib/finance/validation';

type Context = { params: Promise<{ id: string }> };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: Context) {
  try {
    const { supabase, accountId } = await requireEnabledModule('finance', 'agent');
    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: 'Lançamento inválido.' }, { status: 400 });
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

    const { data, error } = await supabase.from('finance_entries')
      .update({ ...input, contact_name_snapshot: contactName })
      .eq('account_id', accountId)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) {
      console.error('[finance] update failed:', error);
      return NextResponse.json({ error: 'Não foi possível salvar o lançamento.' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 });
    return NextResponse.json({ entry: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}
