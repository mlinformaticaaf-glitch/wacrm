'use client';

import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useEnabledModule } from '@/hooks/use-business-config';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ProtocolAction({
  contactId,
  conversationId,
}: {
  contactId: string;
  conversationId: string;
}) {
  const t = useTranslations('Protocols');
  const { canSendMessages } = useAuth();
  const enabled = useEnabledModule('documents_protocols');
  const [open, setOpen] = useState(false);
  const [actType, setActType] = useState('');
  const [protocolNumber, setProtocolNumber] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [saving, setSaving] = useState(false);

  if (!enabled || !canSendMessages) return null;

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch('/api/protocols', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contactId,
          conversation_id: conversationId,
          act_type: actType,
          protocol_number: protocolNumber || null,
          required_documents: [],
          status: 'received',
          due_at: dueAt ? new Date(dueAt).toISOString() : null,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveError'));
      setOpen(false);
      setActType('');
      setProtocolNumber('');
      setDueAt('');
      toast.success(t('inboxCreated'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={t('createFromConversation')}
        aria-label={t('createFromConversation')}
        onClick={() => setOpen(true)}
      >
        <FileText className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('createFromConversation')}</DialogTitle>
            <DialogDescription>{t('formDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void create(event)} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="inbox-protocol-act">{t('actType')}</Label>
              <Input id="inbox-protocol-act" required maxLength={160} value={actType} onChange={(event) => setActType(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="inbox-protocol-number">{t('number')}</Label>
              <Input id="inbox-protocol-number" maxLength={80} value={protocolNumber} onChange={(event) => setProtocolNumber(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="inbox-protocol-due">{t('dueAt')}</Label>
              <Input id="inbox-protocol-due" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>{t('cancel')}</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {saving ? t('saving') : t('create')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
