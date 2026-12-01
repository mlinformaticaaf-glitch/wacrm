'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, Pencil, Plus, Search, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import { createClient } from '@/lib/supabase/client';
import {
  SERVICE_ORDER_PRIORITIES,
  SERVICE_ORDER_STATUSES,
  type ServiceOrderPriority,
  type ServiceOrderStatus,
} from '@/lib/service-orders/validation';
import { readServiceOrderSettings } from '@/lib/service-orders/settings';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';

interface ServiceOrder {
  id: string;
  contact_id: string;
  conversation_id: string | null;
  contact_name_snapshot: string;
  equipment: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  reported_issue: string;
  diagnosis: string | null;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  estimate_minor: number | string | null;
  currency: string;
  due_at: string | null;
  warranty_days: number;
  warranty_terms: string;
  checklist: { title: string; completed: boolean; completed_at: string | null }[];
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string;
}

interface OrderForm {
  contact_id: string;
  conversation_id: string | null;
  equipment: string;
  brand: string;
  model: string;
  serial_number: string;
  reported_issue: string;
  diagnosis: string;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  estimate: string;
  due_at: string;
  warranty_days: number;
  warranty_terms: string;
  checklist: { title: string; completed: boolean; completed_at: string | null }[];
}

const EMPTY_FORM: OrderForm = {
  contact_id: '',
  conversation_id: null,
  equipment: '',
  brand: '',
  model: '',
  serial_number: '',
  reported_issue: '',
  diagnosis: '',
  status: 'received',
  priority: 'normal',
  estimate: '',
  due_at: '',
  warranty_days: 0,
  warranty_terms: '',
  checklist: [],
};
const SELECT_CLASS = 'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PAGE_SIZE = 25;

function toDecimal(value: number | string | null) {
  if (value === null) return '';
  const amount = BigInt(String(value));
  const hundred = BigInt(100);
  return `${amount / hundred}.${String(amount % hundred).padStart(2, '0')}`;
}

function toMinor(value: string) {
  if (!value) return null;
  if (!/^\d{1,13}(?:[.,]\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  return (BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))).toString();
}

function formatEstimate(value: number | string, currency: string) {
  const amount = BigInt(String(value));
  const fraction = String(amount % BigInt(100)).padStart(2, '0');
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(amount / BigInt(100))
    .map((part) => part.type === 'fraction' ? fraction : part.value)
    .join('');
}

function toLocalDateTime(value: string) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formFromOrder(order: ServiceOrder): OrderForm {
  return {
    contact_id: order.contact_id,
    conversation_id: order.conversation_id,
    equipment: order.equipment,
    brand: order.brand ?? '',
    model: order.model ?? '',
    serial_number: order.serial_number ?? '',
    reported_issue: order.reported_issue,
    diagnosis: order.diagnosis ?? '',
    status: order.status,
    priority: order.priority,
    estimate: toDecimal(order.estimate_minor),
    due_at: order.due_at ? toLocalDateTime(order.due_at) : '',
    warranty_days: order.warranty_days,
    warranty_terms: order.warranty_terms,
    checklist: (order.checklist ?? []).map((item) => ({
      title: item.title,
      completed: item.completed,
      completed_at: item.completed_at ?? null,
    })),
  };
}

export function ServiceOrdersView() {
  const t = useTranslations('ServiceOrders');
  const { accountId, canSendMessages, canEditSettings } = useAuth();
  const { modules } = useBusinessConfig();
  const settings = readServiceOrderSettings(modules.find((moduleEntry) => moduleEntry.key === 'service_orders')?.workspace_settings);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceOrder | null>(null);
  const [form, setForm] = useState<OrderForm>(EMPTY_FORM);

  const statusLabel = useCallback(
    (status: ServiceOrderStatus) => settings.statusLabels[status] || t(`statuses.${status}`),
    [settings.statusLabels, t],
  );
  const priorityLabel = useCallback((priority: ServiceOrderPriority) => t(`priorities.${priority}`), [t]);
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
        const response = await fetch(`/api/service-orders?${params}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t('loadError'));
        setOrders(body.orders);
        setTotal(body.total);
      } catch (error) {
        if (!controller.signal.aborted) {
          toast.error(error instanceof Error ? error.message : t('loadError'));
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, query, statusFilter, refresh, t]);

  const start = (order?: ServiceOrder, contactId?: string, conversationId?: string) => {
    setEditing(order ?? null);
    setForm(order
      ? formFromOrder(order)
      : { ...EMPTY_FORM, contact_id: contactId ?? '', conversation_id: conversationId ?? null });
    setDialogOpen(true);
  };

  function update<K extends keyof OrderForm>(key: K, value: OrderForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const estimateMinor = toMinor(form.estimate);
    if (estimateMinor === undefined) {
      toast.error(t('invalidEstimate'));
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/service-orders/${editing.id}` : '/api/service-orders', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          checklist: editing ? form.checklist : undefined,
          estimate_minor: estimateMinor,
          due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveError'));
      setDialogOpen(false);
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
              href="/service-orders/settings"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:px-2.5"
            >
              <Settings2 className="size-4" />{t('settings')}
            </Link>
          )}
          {canSendMessages && (
            <Button onClick={() => start()}>
              <Plus className="size-4" />
              {t('new')}
            </Button>
          )}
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
          {SERVICE_ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>{statusLabel(status)}</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground" role="status">{t('loading')}</p>
        ) : orders.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{order.equipment} <span className="text-xs font-normal text-muted-foreground">· {order.id.slice(0, 8).toUpperCase()}</span></p>
                  <p className="text-xs text-muted-foreground">
                    {order.contact_name_snapshot || contactLabel.get(order.contact_id) || t('unknownContact')}
                    {order.brand || order.model ? ` · ${[order.brand, order.model].filter(Boolean).join(' ')}` : ''}
                  </p>
                  <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{order.reported_issue}</p>
                  {order.checklist?.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('checklistProgress', {
                        completed: order.checklist.filter((item) => item.completed).length,
                        total: order.checklist.length,
                      })}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2 py-1">{statusLabel(order.status)}</span>
                  <span className="rounded-full border border-border px-2 py-1">{priorityLabel(order.priority)}</span>
                  {order.warranty_days > 0 && <span className="rounded-full bg-primary/10 px-2 py-1 text-primary">{t('warrantyBadge', { days: order.warranty_days })}</span>}
                  {order.estimate_minor !== null && <span className="font-medium tabular-nums">{formatEstimate(order.estimate_minor, order.currency)}</span>}
                  {order.due_at && <span className="text-muted-foreground">{new Date(order.due_at).toLocaleDateString()}</span>}
                </div>
                {canSendMessages && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('editOrder', { equipment: order.equipment })}
                    onClick={() => start(order)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                )}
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

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? t('edit') : t('new')}</DialogTitle>
            <DialogDescription>{t('formDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void save(event)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="service-order-contact">{t('contact')}</Label>
                <select id="service-order-contact" className={SELECT_CLASS} required value={form.contact_id} onChange={(event) => { update('contact_id', event.target.value); update('conversation_id', null); }}>
                  <option value="">{t('selectContact')}</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name?.trim() || contact.phone}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-equipment">{t('equipment')}</Label>
                <Input id="service-order-equipment" required maxLength={160} value={form.equipment} onChange={(event) => update('equipment', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-brand">{t('brand')}</Label>
                <Input id="service-order-brand" maxLength={120} value={form.brand} onChange={(event) => update('brand', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-model">{t('model')}</Label>
                <Input id="service-order-model" maxLength={120} value={form.model} onChange={(event) => update('model', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-serial">{t('serialNumber')}</Label>
                <Input id="service-order-serial" maxLength={120} value={form.serial_number} onChange={(event) => update('serial_number', event.target.value)} />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="service-order-issue">{t('reportedIssue')}</Label>
                <Textarea id="service-order-issue" required maxLength={4000} value={form.reported_issue} onChange={(event) => update('reported_issue', event.target.value)} />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="service-order-diagnosis">{t('diagnosis')}</Label>
                <Textarea id="service-order-diagnosis" maxLength={4000} value={form.diagnosis} onChange={(event) => update('diagnosis', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-status">{t('status')}</Label>
                <select id="service-order-status" className={SELECT_CLASS} value={form.status} onChange={(event) => update('status', event.target.value as ServiceOrderStatus)}>
                  {SERVICE_ORDER_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-priority">{t('priority')}</Label>
                <select id="service-order-priority" className={SELECT_CLASS} value={form.priority} onChange={(event) => update('priority', event.target.value as ServiceOrderPriority)}>
                  {SERVICE_ORDER_PRIORITIES.map((priority) => <option key={priority} value={priority}>{priorityLabel(priority)}</option>)}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-estimate">{t('estimate')}</Label>
                <Input id="service-order-estimate" inputMode="decimal" maxLength={16} placeholder="0,00" value={form.estimate} onChange={(event) => update('estimate', event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="service-order-due">{t('dueAt')}</Label>
                <Input id="service-order-due" type="datetime-local" value={form.due_at} onChange={(event) => update('due_at', event.target.value)} />
              </div>
              {editing && (form.warranty_days > 0 || form.warranty_terms) && (
                <div className="grid gap-1 sm:col-span-2">
                  {form.warranty_days > 0 && <p className="text-sm font-medium">{t('warrantyBadge', { days: form.warranty_days })}</p>}
                  {form.warranty_terms && (
                    <>
                      <p className="text-sm font-medium">{t('warrantyTerms')}</p>
                      <p className="text-sm text-muted-foreground">{form.warranty_terms}</p>
                    </>
                  )}
                </div>
              )}
              {editing && form.checklist.length > 0 && (
                <fieldset className="grid gap-3 sm:col-span-2">
                  <legend className="text-sm font-medium">{t('checklistTitle')}</legend>
                  {form.checklist.map((item, index) => (
                    <label key={`${item.title}-${index}`} className="flex items-start gap-2 text-sm">
                      <Checkbox
                        checked={item.completed}
                        onCheckedChange={(checked) => update('checklist', form.checklist.map((entry, entryIndex) => (
                          entryIndex === index
                            ? {
                                ...entry,
                                completed: checked === true,
                                completed_at: checked === true ? entry.completed_at ?? new Date().toISOString() : null,
                              }
                            : entry
                        )))}
                      />
                      <span className={item.completed ? 'text-muted-foreground line-through' : ''}>{item.title}</span>
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setDialogOpen(false)}>{t('cancel')}</Button>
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
