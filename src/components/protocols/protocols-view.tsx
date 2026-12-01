'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, Pencil, Plus, Search, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { createClient } from '@/lib/supabase/client';
import { PROTOCOL_STATUSES, type ProtocolStatus } from '@/lib/protocols/validation';
import { readProtocolSettings } from '@/lib/protocols/settings';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Protocol {
  id: string;
  contact_id: string;
  conversation_id: string | null;
  contact_name_snapshot: string;
  protocol_number: string | null;
  act_type: string;
  interested_party: string | null;
  required_documents: string[];
  notes: string | null;
  status: ProtocolStatus;
  due_at: string | null;
  fee_minor: number | string | null;
  currency: string;
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string;
}

interface ProtocolForm {
  contact_id: string;
  conversation_id: string | null;
  protocol_number: string;
  act_type: string;
  interested_party: string;
  required_documents: string;
  notes: string;
  status: ProtocolStatus;
  due_at: string;
  fee: string;
}

const EMPTY_FORM: ProtocolForm = {
  contact_id: '',
  conversation_id: null,
  protocol_number: '',
  act_type: '',
  interested_party: '',
  required_documents: '',
  notes: '',
  status: 'received',
  due_at: '',
  fee: '',
};
const SELECT_CLASS = 'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PAGE_SIZE = 25;

function feeToDecimal(value: number | string | null) {
  if (value === null) return '';
  const amount = BigInt(String(value));
  const hundred = BigInt(100);
  return `${amount / hundred}.${String(amount % hundred).padStart(2, '0')}`;
}

function feeToMinor(value: string) {
  if (!value) return null;
  if (!/^\d{1,13}(?:[.,]\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  return (BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))).toString();
}

function formatFee(value: number | string, currency: string) {
  const amount = BigInt(String(value));
  const hundred = BigInt(100);
  const fraction = String(amount % hundred).padStart(2, '0');
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(amount / hundred)
    .map((part) => part.type === 'fraction' ? fraction : part.value)
    .join('');
}

function localDateTime(value: string) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formFromProtocol(protocol: Protocol): ProtocolForm {
  return {
    contact_id: protocol.contact_id,
    conversation_id: protocol.conversation_id,
    protocol_number: protocol.protocol_number ?? '',
    act_type: protocol.act_type,
    interested_party: protocol.interested_party ?? '',
    required_documents: (protocol.required_documents ?? []).join('\n'),
    notes: protocol.notes ?? '',
    status: protocol.status,
    due_at: protocol.due_at ? localDateTime(protocol.due_at) : '',
    fee: feeToDecimal(protocol.fee_minor),
  };
}

export function ProtocolsView() {
  const t = useTranslations('Protocols');
  const { accountId, canSendMessages, canEditSettings } = useAuth();
  const { modules } = useBusinessConfig();
  const protocolSettings = readProtocolSettings(modules.find((module) => module.key === 'documents_protocols')?.workspace_settings);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Protocol | null>(null);
  const [form, setForm] = useState<ProtocolForm>(EMPTY_FORM);

  const statusLabel = (status: ProtocolStatus) => t(`statuses.${status}`);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const contactLabel = useMemo(() => new Map(contacts.map((contact) => [
    contact.id,
    contact.name?.trim() || contact.phone,
  ])), [contacts]);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    createClient()
      .from('contacts')
      .select('id,name,phone')
      .eq('account_id', accountId)
      .order('name')
      .limit(500)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast.error(t('contactsError'));
          return;
        }
        setContacts(data ?? []);
      });
    return () => { active = false; };
  }, [accountId, t]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
        if (query.trim()) params.set('search', query.trim());
        if (statusFilter) params.set('status', statusFilter);
        const response = await fetch(`/api/protocols?${params}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t('loadError'));
        setProtocols(body.protocols);
        setTotal(body.total);
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : t('loadError'));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, query, statusFilter, refresh, t]);

  function start(protocol?: Protocol, contactId?: string, conversationId?: string) {
    setEditing(protocol ?? null);
    setForm(protocol
      ? formFromProtocol(protocol)
      : { ...EMPTY_FORM, contact_id: contactId ?? '', conversation_id: conversationId ?? null });
    setOpen(true);
  }

  function update<K extends keyof ProtocolForm>(key: K, value: ProtocolForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const feeMinor = feeToMinor(form.fee);
    if (feeMinor === undefined) {
      toast.error(t('invalidFee'));
      return;
    }
    const requiredDocuments = form.required_documents
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (requiredDocuments.length > 50 || requiredDocuments.some((item) => item.length > 160)) {
      toast.error(t('invalidDocuments'));
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/protocols/${editing.id}` : '/api/protocols', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          required_documents: requiredDocuments,
          fee_minor: feeMinor,
          due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveError'));
      setOpen(false);
      setRefresh((value) => value + 1);
      toast.success(t('saveSuccess'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
        </div>
        <div className="flex items-center gap-2">
          {canEditSettings && (
            <Link
              href="/protocols/settings"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:px-2.5"
            >
              <Settings2 className="size-4" />{t('settings')}
            </Link>
          )}
          {canSendMessages && <Button onClick={() => start()}><Plus className="size-4" />{t('new')}</Button>}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            aria-label={t('searchLabel')}
            className="pl-9"
            maxLength={160}
            placeholder={t('searchPlaceholder')}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(1); }}
          />
        </div>
        <select
          aria-label={t('statusFilter')}
          className={SELECT_CLASS}
          value={statusFilter}
          onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
        >
          <option value="">{t('allStatuses')}</option>
          {PROTOCOL_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground" role="status">{t('loading')}</p>
        ) : protocols.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {protocols.map((protocol) => (
              <li key={protocol.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">
                    {protocol.act_type}
                    {protocol.protocol_number && <span className="ml-2 text-xs font-normal text-muted-foreground">· {protocol.protocol_number}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{protocol.contact_name_snapshot || contactLabel.get(protocol.contact_id) || t('unknownContact')}</p>
                  <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{protocol.required_documents?.join(' · ') || protocol.notes || t('noDocuments')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2 py-1">{statusLabel(protocol.status)}</span>
                  {protocol.due_at && <span className="text-muted-foreground">{new Date(protocol.due_at).toLocaleDateString()}</span>}
                  {protocol.fee_minor !== null && <span className="font-medium tabular-nums">{formatFee(protocol.fee_minor, protocol.currency)}</span>}
                </div>
                {canSendMessages && <Button variant="ghost" size="icon-sm" aria-label={t('editProtocol', { act: protocol.act_type })} onClick={() => start(protocol)}><Pencil className="size-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{t('pagination', { total, page, pages })}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>{t('previous')}</Button>
          <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>{t('next')}</Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? t('edit') : t('new')}</DialogTitle>
            <DialogDescription>{t('formDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void save(event)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="protocol-contact">{t('contact')}</Label>
                <select
                  id="protocol-contact"
                  className={SELECT_CLASS}
                  required
                  value={form.contact_id}
                  onChange={(event) => { update('contact_id', event.target.value); update('conversation_id', null); }}
                >
                  <option value="">{t('selectContact')}</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name?.trim() || contact.phone}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="protocol-number">{t('number')}</Label>
                <Input id="protocol-number" maxLength={80} placeholder={t('autoNumber')} value={form.protocol_number} onChange={(event) => update('protocol_number', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="protocol-act">{t('actType')}</Label>
                <Input id="protocol-act" list="protocol-type-options" required maxLength={160} value={form.act_type} onChange={(event) => update('act_type', event.target.value)} />
                <datalist id="protocol-type-options">
                  {protocolSettings.protocolTypes.map((type) => <option key={type} value={type} />)}
                </datalist>
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="protocol-interested">{t('interestedParty')}</Label>
                <Input id="protocol-interested" maxLength={160} value={form.interested_party} onChange={(event) => update('interested_party', event.target.value)} />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="protocol-documents">{t('requiredDocuments')}</Label>
                <Textarea id="protocol-documents" maxLength={8500} placeholder={t('documentsPlaceholder')} value={form.required_documents} onChange={(event) => update('required_documents', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="protocol-status">{t('status')}</Label>
                <select id="protocol-status" className={SELECT_CLASS} value={form.status} onChange={(event) => update('status', event.target.value as ProtocolStatus)}>
                  {PROTOCOL_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="protocol-due">{t('dueAt')}</Label>
                <Input id="protocol-due" type="datetime-local" value={form.due_at} onChange={(event) => update('due_at', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="protocol-fee">{t('fee')}</Label>
                <Input id="protocol-fee" inputMode="decimal" maxLength={16} placeholder="0,00" value={form.fee} onChange={(event) => update('fee', event.target.value)} />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="protocol-notes">{t('notes')}</Label>
                <Textarea id="protocol-notes" maxLength={4000} value={form.notes} onChange={(event) => update('notes', event.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>{t('cancel')}</Button>
              <Button type="submit" disabled={saving || !canSendMessages}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {saving ? t('saving') : t('save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
