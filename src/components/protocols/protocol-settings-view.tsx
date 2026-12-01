'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { DEFAULT_PROTOCOL_SETTINGS, readProtocolSettings, validateProtocolSettings, type ProtocolSettings } from '@/lib/protocols/settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function optionsToText(options: string[]) {
  return options.join('\n');
}

function textToOptions(value: string) {
  return value.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
}

export function ProtocolSettingsView() {
  const t = useTranslations('ProtocolSettings');
  const { canEditSettings, profileLoading } = useAuth();
  const { modules, loading, reload } = useBusinessConfig();
  const protocolModule = modules.find((entry) => entry.key === 'documents_protocols');
  const storedSettings = readProtocolSettings(protocolModule?.workspace_settings ?? DEFAULT_PROTOCOL_SETTINGS);
  const [draft, setDraft] = useState<ProtocolSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const form = draft ?? storedSettings;

  async function save() {
    const settings = validateProtocolSettings(form);
    if (!settings) {
      toast.error(t('invalidOptions'));
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/protocols/settings', {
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
          href="/protocols"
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
          <CardTitle>{t('typesTitle')}</CardTitle>
          <CardDescription>{t('typesDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Label htmlFor="protocol-types">{t('typesLabel')}</Label>
          <Textarea
            id="protocol-types"
            disabled={!canEditSettings || profileLoading || saving}
            maxLength={8100}
            value={optionsToText(form.protocolTypes)}
            onChange={(event) => setDraft((current) => ({
              ...(current ?? storedSettings),
              protocolTypes: textToOptions(event.target.value),
            }))}
          />
          <p className="text-xs text-muted-foreground">{t('typesHint')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('numberingTitle')}</CardTitle>
          <CardDescription>{t('numberingDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="protocol-prefix">{t('prefix')}</Label>
            <Input
              id="protocol-prefix"
              maxLength={20}
              disabled={!canEditSettings || profileLoading || saving}
              value={form.numberingPrefix}
              onChange={(event) => setDraft((current) => ({
                ...(current ?? storedSettings),
                numberingPrefix: event.target.value,
              }))}
            />
            <p className="text-xs text-muted-foreground">{t('prefixHint')}</p>
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="protocol-deadline">{t('defaultDeadline')}</Label>
            <Input
              id="protocol-deadline"
              type="number"
              min={0}
              max={3650}
              step={1}
              disabled={!canEditSettings || profileLoading || saving}
              value={form.defaultDeadlineDays}
              onChange={(event) => setDraft((current) => ({
                ...(current ?? storedSettings),
                defaultDeadlineDays: Number(event.target.value),
              }))}
            />
            <p className="text-xs text-muted-foreground">{t('deadlineHint')}</p>
          </div>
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
