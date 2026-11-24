import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { isResourceUuid, validateResourceBlock } from '@/lib/agenda/resource-availability';

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (!isResourceUuid(id)) return NextResponse.json({ error: 'Profissional inválido.' }, { status: 400 });
    const { supabase, accountId } = await getCurrentAccount();
    const { data: resource, error: resourceError } = await supabase.from('business_resources').select('id').eq('account_id', accountId).eq('id', id).maybeSingle();
    if (resourceError) return NextResponse.json({ error: 'Não foi possível carregar o profissional.' }, { status: 500 });
    if (!resource) return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    const { data, error } = await supabase.from('resource_blocks').select('id,starts_at,ends_at,reason').eq('account_id', accountId).eq('resource_id', id).order('starts_at', { ascending: false }).limit(500);
    if (error) return NextResponse.json({ error: 'Não foi possível carregar os bloqueios.' }, { status: 500 });
    return NextResponse.json({ blocks: data ?? [] });
  } catch (error) { return toErrorResponse(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (!isResourceUuid(id)) return NextResponse.json({ error: 'Profissional inválido.' }, { status: 400 });
    const { supabase, accountId } = await requireRole('admin');
    const input = validateResourceBlock(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Bloqueio inválido.' }, { status: 400 });
    const { data: resource, error: resourceError } = await supabase.from('business_resources').select('id').eq('account_id', accountId).eq('id', id).maybeSingle();
    if (resourceError) return NextResponse.json({ error: 'Não foi possível carregar o profissional.' }, { status: 500 });
    if (!resource) return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    const { data, error } = await supabase.from('resource_blocks').insert({ account_id: accountId, resource_id: id, starts_at: input.startsAt, ends_at: input.endsAt, reason: input.reason }).select('id,starts_at,ends_at,reason').single();
    if (error?.code === '23P01') return NextResponse.json({ error: 'O período contém um atendimento já agendado.' }, { status: 409 });
    if (error) return NextResponse.json({ error: 'Não foi possível criar o bloqueio.' }, { status: 500 });
    return NextResponse.json({ block: data }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
