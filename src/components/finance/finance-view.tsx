'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, Pencil, Plus, Search, Settings2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { createClient } from '@/lib/supabase/client';
import { FINANCE_DIRECTIONS, FINANCE_STATUSES, type FinanceDirection, type FinanceStatus } from '@/lib/finance/validation';
import { readFinanceSettings } from '@/lib/finance/settings';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface FinanceEntry {
  id: string;
  contact_id: string | null;
  contact_name_snapshot: string | null;
  direction: FinanceDirection;
  description: string;
  category: string | null;
  amount_minor: number | string;
  currency: string;
  status: FinanceStatus;
  due_at: string | null;
  paid_at: string | null;
  payment_method: string | null;
  notes: string | null;
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string;
}

interface EntryForm {
  contact_id: string;
  direction: FinanceDirection;
  description: string;
  category: string;
  amount: string;
  status: FinanceStatus;
  due_at: string;
  paid_at: string;
  payment_method: string;
  notes: string;
}

const EMPTY_FORM: EntryForm = {
  contact_id: '',
  direction: 'income',
  description: '',
  category: '',
  amount: '',
  status: 'pending',
  due_at: '',
  paid_at: '',
  payment_method: '',
  notes: '',
};
const PAGE_SIZE = 25;
const SELECT_CLASS = 'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function amountToMinor(value: string) {
  if (!/^\d{1,13}(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  return (BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))).toString();
}

function amountToDecimal(value: number | string) {
  const minor = BigInt(String(value));
  return `${minor / BigInt(100)}.${String(minor % BigInt(100)).padStart(2, '0')}`;
}

function localDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formatCurrency(minor: number | string, currency: string) {
  const value = BigInt(String(minor));
  const fraction = String(value % BigInt(100)).padStart(2, '0');
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2 })
    .formatToParts(Number(value / BigInt(100)))
    .map((part) => part.type === 'fraction' ? fraction : part.value)
    .join('');
}

function formFromEntry(entry: FinanceEntry): EntryForm {
  return {
    contact_id: entry.contact_id ?? '',
    direction: entry.direction,
    description: entry.description,
    category: entry.category ?? '',
    amount: amountToDecimal(entry.amount_minor),
    status: entry.status,
    due_at: localDateTime(entry.due_at),
    paid_at: localDateTime(entry.paid_at),
    payment_method: entry.payment_method ?? '',
    notes: entry.notes ?? '',
  };
}

export function FinanceView() {
  const t = useTranslations('Finance');
  const { accountId, canSendMessages, canEditSettings } = useAuth();
  const { modules } = useBusinessConfig();
  const settings = readFinanceSettings(modules.find((module) => module.key === 'finance')?.workspace_settings);
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [query, setQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceEntry | null>(null);
  const [form, setForm] = useState<EntryForm>(EMPTY_FORM);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const contactLabels = useMemo(() => new Map(contacts.map((contact) => [
    contact.id,
    contact.name?.trim() || contact.phone,
  ])), [contacts]);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    createClient().from('contacts').select('id,name,phone').eq('account_id', accountId).order('name').limit(500)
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
        if (directionFilter) params.set('direction', directionFilter);
        if (statusFilter) params.set('status', statusFilter);
        const response = await fetch(`/api/finance?${params}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t('loadError'));
        setEntries(body.entries);
        setTotal(body.total);
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : t('loadError'));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, query, directionFilter, statusFilter, refresh, t]);

  function start(entry?: FinanceEntry) {
    setEditing(entry ?? null);
    setForm(entry ? formFromEntry(entry) : EMPTY_FORM);
    setOpen(true);
  }

  function update<K extends keyof EntryForm>(key: K, value: EntryForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountMinor = amountToMinor(form.amount);
    if (!amountMinor) {
      toast.error(t('invalidAmount'));
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/finance/${editing.id}` : '/api/finance', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: form.contact_id || null,
          direction: form.direction,
          description: form.description,
          category: form.category || null,
          amount_minor: amountMinor,
          status: form.status,
          due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
          paid_at: form.paid_at ? new Date(form.paid_at).toISOString() : null,
          payment_method: form.payment_method || null,
          notes: form.notes || null,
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
        <div className="flex items-start gap-3">
          <span className="bg-primary/10 text-primary mt-1 flex size-10 shrink-0 items-center justify-center rounded-xl"><Wallet className="size-5" /></span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canEditSettings && (
            <Link
              href="/finance/settings"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:px-2.5"
            >
              <Settings2 className="size-4" />{t('settings')}
            </Link>
          )}
          {canSendMessages && <Button onClick={() => start()}><Plus className="size-4" />{t('new')}</Button>}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input aria-label={t('searchLabel')} className="pl-9" maxLength={160} placeholder={t('searchPlaceholder')} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        </div>
        <select aria-label={t('directionFilter')} className={SELECT_CLASS} value={directionFilter} onChange={(event) => { setDirectionFilter(event.target.value); setPage(1); }}>
          <option value="">{t('allDirections')}</option>
          {FINANCE_DIRECTIONS.map((direction) => <option key={direction} value={direction}>{t(`directions.${direction}`)}</option>)}
        </select>
        <select aria-label={t('statusFilter')} className={SELECT_CLASS} value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          {FINANCE_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground" role="status">{t('loading')}</p>
        ) : entries.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <span className={`rounded-full px-2 py-1 text-xs font-medium ${entry.direction === 'income' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'}`}>
                  {t(`directions.${entry.direction}`)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{entry.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.contact_name_snapshot || (entry.contact_id ? contactLabels.get(entry.contact_id) : null) || t('noContact')}
                    {entry.category && ` · ${entry.category}`}
                    {entry.payment_method && ` · ${entry.payment_method}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2 py-1">{t(`statuses.${entry.status}`)}</span>
                  {entry.due_at && <span className="text-muted-foreground">{new Date(entry.due_at).toLocaleDateString()}</span>}
                  <span className="font-semibold tabular-nums">{formatCurrency(entry.amount_minor, entry.currency)}</span>
                </div>
                {canSendMessages && <Button variant="ghost" size="icon-sm" aria-label={t('editEntry', { description: entry.description })} onClick={() => start(entry)}><Pencil className="size-4" /></Button>}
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
              <div className="grid gap-2">
                <Label htmlFor="finance-direction">{t('direction')}</Label>
                <select id="finance-direction" className={SELECT_CLASS} value={form.direction} onChange={(event) => update('direction', event.target.value as FinanceDirection)}>
                  {FINANCE_DIRECTIONS.map((direction) => <option key={direction} value={direction}>{t(`directions.${direction}`)}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-status">{t('status')}</Label>
                <select id="finance-status" className={SELECT_CLASS} value={form.status} onChange={(event) => update('status', event.target.value as FinanceStatus)}>
                  {FINANCE_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}
                </select>
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="finance-description">{t('descriptionField')}</Label>
                <Input id="finance-description" required maxLength={240} value={form.description} onChange={(event) => update('description', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-amount">{t('amount')}</Label>
                <Input id="finance-amount" required inputMode="decimal" maxLength={16} placeholder="0,00" value={form.amount} onChange={(event) => update('amount', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-category">{t('category')}</Label>
                <Input id="finance-category" list="finance-category-options" maxLength={80} value={form.category} onChange={(event) => update('category', event.target.value)} />
                <datalist id="finance-category-options">
                  {(form.direction === 'income' ? settings.incomeCategories : settings.expenseCategories).map((category) => <option key={category} value={category} />)}
                </datalist>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-contact">{t('contact')}</Label>
                <select id="finance-contact" className={SELECT_CLASS} value={form.contact_id} onChange={(event) => update('contact_id', event.target.value)}>
                  <option value="">{t('noContact')}</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name?.trim() || contact.phone}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-payment">{t('paymentMethod')}</Label>
                <Input id="finance-payment" list="finance-payment-options" maxLength={80} value={form.payment_method} onChange={(event) => update('payment_method', event.target.value)} />
                <datalist id="finance-payment-options">
                  {settings.paymentMethods.map((method) => <option key={method} value={method} />)}
                </datalist>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="finance-due">{t('dueAt')}</Label>
                <Input id="finance-due" type="datetime-local" value={form.due_at} onChange={(event) => update('due_at', event.target.value)} />
              </div>
              {form.status === 'paid' && <div className="grid gap-2">
                <Label htmlFor="finance-paid">{t('paidAt')}</Label>
                <Input id="finance-paid" type="datetime-local" value={form.paid_at} onChange={(event) => update('paid_at', event.target.value)} />
              </div>}
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="finance-notes">{t('notes')}</Label>
                <Textarea id="finance-notes" maxLength={2000} value={form.notes} onChange={(event) => update('notes', event.target.value)} />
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
