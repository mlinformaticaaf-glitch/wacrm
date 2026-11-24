import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { isResourceUuid } from '@/lib/agenda/resource-availability';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; blockId: string }> }) {
  try {
    const { id, blockId } = await params;
    if (!isResourceUuid(id) || !isResourceUuid(blockId)) return NextResponse.json({ error: 'Bloqueio inválido.' }, { status: 400 });
    const { supabase, accountId } = await requireRole('admin');
    const { data, error } = await supabase.from('resource_blocks').delete().eq('account_id', accountId).eq('resource_id', id).eq('id', blockId).select('id').maybeSingle();
    if (error) return NextResponse.json({ error: 'Não foi possível remover o bloqueio.' }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Bloqueio não encontrado.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
