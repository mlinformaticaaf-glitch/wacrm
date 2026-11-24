import { NextResponse } from 'next/server';

import { requireRole, toErrorResponse } from '@/lib/auth/account';

const POLICY_COLUMNS =
  'id, account_id, name, first_response_minutes, reply_minutes, business_hours_only, warning_threshold_percent, applies_to_sector_id, is_default, is_active, created_at, updated_at';

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const { data, error } = await ctx.supabase
      .from('sla_policies')
      .select(POLICY_COLUMNS)
      .eq('account_id', ctx.accountId)
      .eq('is_default', true)
      .maybeSingle();

    if (error) {
      console.error('[GET /api/sla-policies] load error:', error);
      return NextResponse.json({ error: 'Failed to load SLA policy' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Default SLA policy not found' }, { status: 404 });
    }

    return NextResponse.json({ policy: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = (await request.json()) as Record<string, unknown>;
    const firstResponseMinutes = body.first_response_minutes;
    const replyMinutes = body.reply_minutes;
    const warningThresholdPercent = body.warning_threshold_percent;
    const businessHoursOnly = body.business_hours_only;

    if (
      !isIntegerInRange(firstResponseMinutes, 1, 43200) ||
      !isIntegerInRange(replyMinutes, 1, 43200) ||
      !isIntegerInRange(warningThresholdPercent, 1, 100) ||
      typeof businessHoursOnly !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Invalid SLA policy values' }, { status: 400 });
    }

    const { data, error } = await ctx.supabase
      .from('sla_policies')
      .update({
        first_response_minutes: firstResponseMinutes,
        reply_minutes: replyMinutes,
        warning_threshold_percent: warningThresholdPercent,
        business_hours_only: businessHoursOnly,
      })
      .eq('account_id', ctx.accountId)
      .eq('is_default', true)
      .select(POLICY_COLUMNS)
      .maybeSingle();

    if (error) {
      console.error('[PUT /api/sla-policies] update error:', error);
      return NextResponse.json({ error: 'Failed to save SLA policy' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Default SLA policy not found' }, { status: 404 });
    }

    return NextResponse.json({ policy: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}
