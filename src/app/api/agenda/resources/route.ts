import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount();
    const { data, error } = await supabase.from('business_resources').select('id,name,active').eq('account_id', accountId).order('name');
    if (error) return NextResponse.json({ error: 'Não foi possível carregar profissionais.' }, { status: 500 });
    return NextResponse.json({ resources: data ?? [] });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body: unknown = await request.json().catch(() => null);
    const name = body && typeof body === 'object' && 'name' in body && typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) return NextResponse.json({ error: 'Informe um nome de até 120 caracteres.' }, { status: 400 });
    const { data, error } = await supabase.from('business_resources').insert({ account_id: accountId, name }).select('id,name,active').single();
    if (error) return NextResponse.json({ error: 'Não foi possível cadastrar o profissional.' }, { status: 500 });
    return NextResponse.json({ resource: data }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
