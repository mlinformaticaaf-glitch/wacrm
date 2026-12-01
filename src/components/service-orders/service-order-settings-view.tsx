'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { DEFAULT_SERVICE_ORDER_SETTINGS, readServiceOrderSettings, validateServiceOrderSettings, type ServiceOrderSettings } from '@/lib/service-orders/settings';
import { SERVICE_ORDER_STATUSES, type ServiceOrderStatus } from '@/lib/service-orders/validation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function checklistToText(items: string[]) {
  return items.join('\n');
}

function textToChecklist(value: string) {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

export function ServiceOrderSettingsView() {
  const t = useTranslations('ServiceOrderSettings');
  const tOrders = useTranslations('ServiceOrders');
  const { canEditSettings, profileLoading } = useAuth();
  const { modules, loading, reload } = useBusinessConfig();
  const serviceOrdersModule = modules.find((entry) => entry.key === 'service_orders');
  const storedSettings = readServiceOrderSettings(serviceOrdersModule?.workspace_settings ?? DEFAULT_SERVICE_ORDER_SETTINGS);
  const [draft, setDraft] = useState<ServiceOrderSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const form = draft ?? storedSettings;

  async function save() {
    const settings = validateServiceOrderSettings(form);
    if (!settings) {
      toast.error(t('invalidOptions'));
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/service-orders/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || t('saveError'));
      if (!await reload()) throw new Error(t('reloadError'));
      setDraft(settings);
      toast.success(t('saveSuccess'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">{t('loading')}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-3">
        <Link
          href="/service-orders"
          className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-4" />{t('back')}
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{t('warrantyTitle')}</CardTitle>
          <CardDescription>{t('warrantyDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor="service-order-warranty-days">{t('warrantyDays')}</Label>
            <Input
              id="service-order-warranty-days"
              type="number"
              min={0}
              max={3650}
              step={1}
              disabled={!canEditSettings || profileLoading || saving}
              value={form.warrantyDays}
              onChange={(event) => setDraft((current) => ({
                ...(current ?? storedSettings),
                warrantyDays: Number(event.target.value),
              }))}
            />
            <p className="text-xs text-muted-foreground">{t('warrantyDaysHint')}</p>
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="service-order-warranty-terms">{t('warrantyTerms')}</Label>
            <Textarea
              id="service-order-warranty-terms"
              maxLength={2000}
              disabled={!canEditSettings || profileLoading || saving}
              value={form.warrantyTerms}
              onChange={(event) => setDraft((current) => ({
                ...(current ?? storedSettings),
                warrantyTerms: event.target.value,
              }))}
            />
            <p className="text-xs text-muted-foreground">{t('warrantyTermsHint')}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('checklistTitle')}</CardTitle>
          <CardDescription>{t('checklistDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Label htmlFor="service-order-checklist">{t('checklistLabel')}</Label>
          <Textarea
            id="service-order-checklist"
            maxLength={8100}
            disabled={!canEditSettings || profileLoading || saving}
            value={checklistToText(form.defaultChecklist)}
            onChange={(event) => setDraft((current) => ({
              ...(current ?? storedSettings),
              defaultChecklist: textToChecklist(event.target.value),
            }))}
          />
          <p className="text-xs text-muted-foreground">{t('checklistHint')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('statusesTitle')}</CardTitle>
          <CardDescription>{t('statusesDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {SERVICE_ORDER_STATUSES.map((status) => (
            <div key={status} className="grid gap-2">
              <Label htmlFor={`service-order-label-${status}`}>{tOrders(`statuses.${status}`)}</Label>
              <Input
                id={`service-order-label-${status}`}
                maxLength={60}
                placeholder={t('useDefault')}
                disabled={!canEditSettings || profileLoading || saving}
                value={form.statusLabels[status] ?? ''}
                onChange={(event) => {
                  const label = event.target.value;
                  setDraft((current) => {
                    const statusLabels = { ...(current ?? storedSettings).statusLabels };
                    if (label.trim()) statusLabels[status as ServiceOrderStatus] = label;
                    else delete statusLabels[status];
                    return { ...(current ?? storedSettings), statusLabels };
                  });
                }}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {!canEditSettings && !profileLoading && <p className="text-sm text-muted-foreground">{t('adminOnly')}</p>}
      {canEditSettings && (
        <div className="flex justify-end">
          <Button type="button" disabled={saving || profileLoading} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {saving ? t('saving') : t('save')}
          </Button>
        </div>
      )}
    </div>
  );
}
