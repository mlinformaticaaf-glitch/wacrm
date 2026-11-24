'use client';

import { useState } from 'react';
import { Loader2, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useEnabledModule } from '@/hooks/use-business-config';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function ServiceOrderAction({
  contactId,
  conversationId,
}: {
  contactId: string;
  conversationId: string;
}) {
  const t = useTranslations('ServiceOrders');
  const { canSendMessages } = useAuth();
  const enabled = useEnabledModule('service_orders');
  const [open, setOpen] = useState(false);
  const [equipment, setEquipment] = useState('');
  const [issue, setIssue] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [saving, setSaving] = useState(false);

  if (!enabled || !canSendMessages) return null;

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch('/api/service-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: contactId,
          conversation_id: conversationId,
          equipment,
          brand,
          model,
          reported_issue: issue,
          status: 'received',
          priority: 'normal',
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveError'));
      setOpen(false);
      setEquipment('');
      setIssue('');
      setBrand('');
      setModel('');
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
        <Wrench className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('createFromConversation')}</DialogTitle>
            <DialogDescription>{t('formDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void create(event)} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="inbox-service-order-equipment">{t('equipment')}</Label>
              <Input id="inbox-service-order-equipment" required maxLength={160} value={equipment} onChange={(event) => setEquipment(event.target.value)} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="inbox-service-order-brand">{t('brand')}</Label>
                <Input id="inbox-service-order-brand" maxLength={120} value={brand} onChange={(event) => setBrand(event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="inbox-service-order-model">{t('model')}</Label>
                <Input id="inbox-service-order-model" maxLength={120} value={model} onChange={(event) => setModel(event.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="inbox-service-order-issue">{t('reportedIssue')}</Label>
              <Textarea id="inbox-service-order-issue" required maxLength={4000} value={issue} onChange={(event) => setIssue(event.target.value)} />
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
