import { NextResponse } from 'next/server';
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { validateBusinessSettings } from '@/lib/business-settings';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const { data, error } = await ctx.supabase.from('account_business_settings').select('*').eq('account_id', ctx.accountId).maybeSingle();
    if (error) return NextResponse.json({ error: 'Não foi possível carregar as configurações.' }, { status: 500 });
    return NextResponse.json({ settings: data });
  } catch (error) { return toErrorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:business-settings:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);
    const settings = validateBusinessSettings(await request.json().catch(() => null));
    if (!settings) return NextResponse.json({ error: 'Dados da empresa inválidos.' }, { status: 400 });
    const { data, error } = await ctx.supabase.from('account_business_settings').upsert({ ...settings, account_id: ctx.accountId }).select('*').single();
    if (error) return NextResponse.json({ error: 'Não foi possível salvar as configurações.' }, { status: 500 });
    return NextResponse.json({ settings: data });
  } catch (error) { return toErrorResponse(error); }
}
