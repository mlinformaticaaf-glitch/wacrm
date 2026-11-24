'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { DEFAULT_FINANCE_SETTINGS, readFinanceSettings, validateFinanceSettings, type FinanceSettings } from '@/lib/finance/settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function optionsToText(options: string[]) {
  return options.join('\n');
}

function textToOptions(value: string) {
  return value.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
}

export function FinanceSettingsView() {
  const t = useTranslations('FinanceSettings');
  const { canEditSettings, profileLoading } = useAuth();
  const { modules, loading, reload } = useBusinessConfig();
  const financeModule = modules.find((module) => module.key === 'finance');
  const storedSettings = readFinanceSettings(financeModule?.workspace_settings ?? DEFAULT_FINANCE_SETTINGS);
  const [draft, setDraft] = useState<FinanceSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const form = draft ?? storedSettings;

  function update<K extends keyof FinanceSettings>(key: K, value: string) {
    setDraft((current) => ({
      ...(current ?? storedSettings),
      [key]: textToOptions(value),
    }));
  }

  async function save() {
    const settings = validateFinanceSettings(form);
    if (!settings) {
      toast.error(t('invalidOptions'));
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/finance/settings', {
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
          href="/finance"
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
          <CardTitle>{t('categoriesTitle')}</CardTitle>
          <CardDescription>{t('categoriesDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="finance-income-categories">{t('incomeCategories')}</Label>
            <Textarea
              id="finance-income-categories"
              aria-describedby="finance-options-hint"
              disabled={!canEditSettings || profileLoading || saving}
              maxLength={4200}
              value={optionsToText(form.incomeCategories)}
              onChange={(event) => update('incomeCategories', event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="finance-expense-categories">{t('expenseCategories')}</Label>
            <Textarea
              id="finance-expense-categories"
              aria-describedby="finance-options-hint"
              disabled={!canEditSettings || profileLoading || saving}
              maxLength={4200}
              value={optionsToText(form.expenseCategories)}
              onChange={(event) => update('expenseCategories', event.target.value)}
            />
          </div>
          <p id="finance-options-hint" className="text-xs text-muted-foreground sm:col-span-2">{t('onePerLine')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('paymentMethodsTitle')}</CardTitle>
          <CardDescription>{t('paymentMethodsDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Label htmlFor="finance-payment-methods">{t('paymentMethods')}</Label>
          <Textarea
            id="finance-payment-methods"
            aria-describedby="finance-payment-methods-hint"
            disabled={!canEditSettings || profileLoading || saving}
            maxLength={2520}
            value={optionsToText(form.paymentMethods)}
            onChange={(event) => update('paymentMethods', event.target.value)}
          />
          <p id="finance-payment-methods-hint" className="text-xs text-muted-foreground">{t('onePerLine')}</p>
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
