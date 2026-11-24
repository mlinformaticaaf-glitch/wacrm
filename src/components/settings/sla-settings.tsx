'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsPanelHead } from '@/components/settings/settings-panel-head';
import type { SlaPolicy } from '@/types';

interface PolicyForm {
  first_response_minutes: number;
  reply_minutes: number;
  warning_threshold_percent: number;
  business_hours_only: boolean;
}

export function SlaSettings() {
  const t = useTranslations('Settings.sla');
  const { canEditSettings, profileLoading } = useAuth();
  const [form, setForm] = useState<PolicyForm>({
    first_response_minutes: 60,
    reply_minutes: 120,
    warning_threshold_percent: 80,
    business_hours_only: true,
  });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch('/api/sla-policies', { cache: 'no-store' });
      if (!response.ok) throw new Error('Failed to load SLA policy');
      const payload = (await response.json()) as { policy: SlaPolicy };
      setForm({
        first_response_minutes: payload.policy.first_response_minutes,
        reply_minutes: payload.policy.reply_minutes,
        warning_threshold_percent: payload.policy.warning_threshold_percent,
        business_hours_only: payload.policy.business_hours_only,
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Loading the workspace policy synchronizes this form with the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch('/api/sla-policies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error('Failed to save SLA policy');
      toast.success(t('saved'));
    } catch {
      toast.error(t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  const disabled = !canEditSettings || profileLoading || saving;
  const updateNumber = (key: keyof Omit<PolicyForm, 'business_hours_only'>, value: string) => {
    setForm((previous) => ({ ...previous, [key]: Number(value) }));
  };

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />
      <Card>
        <CardContent className="pt-6">
          {loading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label={t('loading')} />
          ) : failed ? (
            <div role="alert" className="space-y-3 text-sm text-muted-foreground">
              <p>{t('loadError')}</p>
              <Button variant="outline" onClick={() => void load()}>{t('retry')}</Button>
            </div>
          ) : (
            <form onSubmit={save} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                {([
                  ['first_response_minutes', t('firstResponse'), 43200],
                  ['reply_minutes', t('reply'), 43200],
                  ['warning_threshold_percent', t('warningThreshold'), 100],
                ] as const).map(([key, label, max]) => (
                  <div key={key} className="grid gap-2">
                    <Label htmlFor={`sla-${key}`}>{label}</Label>
                    <Input
                      id={`sla-${key}`}
                      type="number"
                      min={1}
                      max={max}
                      required
                      value={form[key]}
                      disabled={disabled}
                      onChange={(event) => updateNumber(key, event.target.value)}
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-start gap-3 rounded-lg border border-border p-3">
                <input
                  type="checkbox"
                  checked={form.business_hours_only}
                  disabled={disabled}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      business_hours_only: event.target.checked,
                    }))
                  }
                  className="mt-1 accent-primary"
                />
                <span className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">{t('businessHoursOnly')}</span>
                  <span className="text-xs text-muted-foreground">{t('businessHoursDescription')}</span>
                </span>
              </label>

              {!canEditSettings && !profileLoading && (
                <p className="text-xs text-muted-foreground">{t('adminOnly')}</p>
              )}
              {canEditSettings && (
                <Button type="submit" disabled={disabled}>
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  {saving ? t('saving') : t('save')}
                </Button>
              )}
            </form>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
