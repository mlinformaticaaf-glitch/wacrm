'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useEnabledModule } from '@/hooks/use-business-config';
import type { Contact } from '@/types';
import { AppointmentSheet, type TemplateOption } from '@/components/agenda/appointment-sheet';

export function AppointmentAction({ contact }: { contact: Contact }) {
  const t = useTranslations('Agenda');
  const { accountId, canSendMessages } = useAuth();
  const agendaEnabled = useEnabledModule('agenda');
  const [templates, setTemplates] = useState<TemplateOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  if (!canSendMessages || !agendaEnabled) return null;

  async function open() {
    if (!accountId || loading) return;
    setLoading(true);
    try {
      const { data, error } = await createClient().from('message_templates')
        .select('id, name, language, body_text, status')
        .eq('account_id', accountId).eq('status', 'APPROVED').order('name');
      if (error) throw error;
      setTemplates(data ?? []);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setLoading(false);
    }
  }

  return <>
    <button type="button" onClick={() => void open()} disabled={!accountId || loading}
      aria-label={t('newAppointment')} title={t('newAppointment')}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50">
      <CalendarDays className="size-4" />
    </button>
    {templates && <AppointmentSheet editing={null} day={new Date()} contacts={[contact]} templates={templates}
      initialContactId={contact.id} lockContact onClose={() => setTemplates(null)} onSaved={() => {}} />}
  </>;
}
