import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { isResourceUuid, validateAvailability } from '@/lib/agenda/resource-availability';

type Context = { params: Promise<{ id: string }> };
const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (!isResourceUuid(id)) return NextResponse.json({ error: 'Profissional inválido.' }, { status: 400 });
    const { supabase, accountId } = await getCurrentAccount();
    const { data: resource, error: resourceError } = await supabase.from('business_resources').select('id').eq('account_id', accountId).eq('id', id).maybeSingle();
    if (resourceError) return NextResponse.json({ error: 'Não foi possível carregar o profissional.' }, { status: 500 });
    if (!resource) return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    const [settings, windows, business] = await Promise.all([
      supabase.from('resource_availability_settings').select('enabled').eq('account_id', accountId).eq('resource_id', id).maybeSingle(),
      supabase.from('resource_availability_windows').select('weekday,start_minute,end_minute').eq('account_id', accountId).eq('resource_id', id).order('weekday').order('start_minute'),
      supabase.from('account_business_settings').select('timezone').eq('account_id', accountId).maybeSingle(),
    ]);
    if (settings.error || windows.error || business.error) return NextResponse.json({ error: 'Não foi possível carregar a disponibilidade.' }, { status: 500 });
    return NextResponse.json({ enabled: settings.data?.enabled ?? false, configured: !!settings.data, timezone: business.data?.timezone ?? 'America/Sao_Paulo', windows: (windows.data ?? []).map((w) => ({ weekday: w.weekday, start: time(w.start_minute), end: time(w.end_minute) })) });
  } catch (error) { return toErrorResponse(error); }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (!isResourceUuid(id)) return NextResponse.json({ error: 'Profissional inválido.' }, { status: 400 });
    const { supabase, accountId } = await requireRole('admin');
    const input = validateAvailability(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ error: 'Disponibilidade inválida ou horários sobrepostos.' }, { status: 400 });
    const { data: resource, error: resourceError } = await supabase.from('business_resources').select('id').eq('account_id', accountId).eq('id', id).maybeSingle();
    if (resourceError) return NextResponse.json({ error: 'Não foi possível carregar o profissional.' }, { status: 500 });
    if (!resource) return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    const { error } = await supabase.rpc('save_resource_availability', { p_account: accountId, p_resource: id, p_enabled: input.enabled, p_windows: input.windows });
    if (error?.code === '23P01') return NextResponse.json({ error: 'Horários sobrepostos.' }, { status: 409 });
    if (error?.code === '22023') return NextResponse.json({ error: 'Disponibilidade inválida.' }, { status: 400 });
    if (error) return NextResponse.json({ error: 'Não foi possível salvar a disponibilidade.' }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
