import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET(request: Request) {
  const expectedSecrets = [
    process.env.CRON_SECRET,
    process.env.AUTOMATION_CRON_SECRET,
  ].filter((secret): secret is string => !!secret);
  if (expectedSecrets.length === 0) {
    return NextResponse.json({ error: 'SLA cron is not configured' }, { status: 503 });
  }

  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const supplied = bearer ?? request.headers.get('x-cron-secret') ?? '';
  const suppliedBuffer = Buffer.from(supplied);
  const authorized = expectedSecrets.some((secret) => {
    const expectedBuffer = Buffer.from(secret);
    return suppliedBuffer.length === expectedBuffer.length &&
      timingSafeEqual(suppliedBuffer, expectedBuffer);
  });
  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin().rpc('record_due_sla_breaches');
  if (error) {
    console.error('[GET /api/inbox/sla/cron] failed to record SLA breaches:', error);
    return NextResponse.json({ error: 'Failed to record SLA breaches' }, { status: 500 });
  }

  return NextResponse.json({ recorded: data ?? 0 });
}
