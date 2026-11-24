import { NextResponse } from 'next/server';
import { requireEnabledModule, toErrorResponse } from '@/lib/auth/account';
import { validateFinanceSettings } from '@/lib/finance/settings';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';

export async function GET() {
  try {
    const { supabase, accountId } = await requireEnabledModule('finance');
    const { data, error } = await supabase
      .from('workspace_modules')
      .select('settings')
      .eq('account_id', accountId)
      .eq('module_key', 'finance')
      .eq('status', 'enabled')
      .maybeSingle();
    if (error) {
      console.error('[finance-settings] read failed:', error);
      return NextResponse.json({ error: 'Could not load finance settings' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'Finance module is not enabled' }, { status: 403 });
    return NextResponse.json({ settings: data.settings });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireEnabledModule('finance', 'admin');
    const limit = checkRateLimit(`admin:finance-settings:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    const settings = validateFinanceSettings(body);
    if (!settings) {
      return NextResponse.json({ error: 'Invalid finance settings' }, { status: 400 });
    }

    const { error } = await ctx.supabase.rpc('set_workspace_module', {
      p_account_id: ctx.accountId,
      p_module_key: 'finance',
      p_enabled: true,
      p_settings: settings,
    });
    if (error) {
      console.error('[finance-settings] update failed:', error);
      if (error.code === '42501') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      return NextResponse.json({ error: 'Could not save finance settings' }, { status: 500 });
    }
    return NextResponse.json({ settings });
  } catch (error) {
    return toErrorResponse(error);
  }
}
