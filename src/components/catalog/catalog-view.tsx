'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, Pencil, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Item = {
  id: string; item_type: 'product' | 'service'; name: string; description: string | null;
  category: string | null; internal_code: string | null; sku: string | null; barcode: string | null;
  unit: string; price_minor: number | string; cost_minor: number | string | null; currency: string;
  stock_tracked: boolean; stock_quantity: number | string; stock_minimum: number | string;
  duration_minutes: number | null; image_url: string | null; active: boolean;
};
type Form = {
  item_type: 'product' | 'service'; name: string; description: string; category: string;
  internal_code: string; sku: string; barcode: string; unit: string; price: string; cost: string;
  stock_tracked: boolean; stock_quantity: string; stock_minimum: string; duration_minutes: string;
  image_url: string; active: boolean;
};
const emptyForm: Form = { item_type: 'product', name: '', description: '', category: '', internal_code: '', sku: '', barcode: '', unit: 'unidade', price: '', cost: '', stock_tracked: false, stock_quantity: '0', stock_minimum: '0', duration_minutes: '', image_url: '', active: true };
const selectClass = 'h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PAGE_SIZE = 20;

function decimal(minor: number | string) {
  const text = String(minor).padStart(3, '0');
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}

function formatMoney(minor: number | string, currency: string) {
  const text = String(minor).padStart(3, '0');
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 })
      .formatToParts(BigInt(text.slice(0, -2)))
      .map((part) => part.type === 'fraction' ? text.slice(-2) : part.value).join('');
  } catch { return `${currency} ${decimal(minor)}`; }
}

function editForm(item: Item): Form {
  return { item_type: item.item_type, name: item.name, description: item.description ?? '', category: item.category ?? '', internal_code: item.internal_code ?? '', sku: item.sku ?? '', barcode: item.barcode ?? '', unit: item.unit, price: decimal(item.price_minor), cost: item.cost_minor === null ? '' : decimal(item.cost_minor), stock_tracked: item.stock_tracked, stock_quantity: String(item.stock_quantity), stock_minimum: String(item.stock_minimum), duration_minutes: item.duration_minutes?.toString() ?? '', image_url: item.image_url ?? '', active: item.active };
}

export function CatalogView() {
  const { canSendMessages, defaultCurrency } = useAuth();
  const t = useTranslations('Catalog');
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [active, setActive] = useState('');
  const [sort, setSort] = useState('name');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<Item | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort });
      if (search.trim()) params.set('search', search.trim());
      if (category.trim()) params.set('category', category.trim());
      if (type) params.set('type', type);
      if (active) params.set('active', active);
      try {
        const response = await fetch(`/api/catalog?${params}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t('loadError'));
        setItems(body.items); setTotal(body.total);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : t('loadError'));
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, search, category, type, active, sort, refresh, t]);

  const update = useCallback(<K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value })), []);
  function start(item?: Item) { setEditing(item ?? null); setForm(item ? editForm(item) : { ...emptyForm, unit: t('defaultUnit') }); setOpen(true); }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true);
    const payload = { ...form, duration_minutes: form.duration_minutes ? Number(form.duration_minutes) : null,
      ...(form.item_type === 'service' ? { sku: '', barcode: '', cost: '', stock_tracked: false } : {}) };
    try {
      const response = await fetch(editing ? `/api/catalog/${editing.id}` : '/api/catalog', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveError'));
      setOpen(false); setRefresh((value) => value + 1); toast.success(t('saveSuccess'));
    } catch (err) { toast.error(err instanceof Error ? err.message : t('saveError')); }
    finally { setSaving(false); }
  }
  async function duplicate(item: Item) {
    setDuplicating(item.id);
    try {
      const response = await fetch(`/api/catalog/${item.id}/duplicate`, { method: 'POST' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('duplicateError'));
      setRefresh((value) => value + 1); toast.success(t('duplicateSuccess'));
    } catch (err) { toast.error(err instanceof Error ? err.message : t('duplicateError')); }
    finally { setDuplicating(null); }
  }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const field = (label: string, key: 'name' | 'category' | 'internal_code' | 'sku' | 'barcode' | 'unit' | 'price' | 'cost' | 'stock_quantity' | 'stock_minimum' | 'duration_minutes' | 'image_url', props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-2"><Label htmlFor={`catalog-${key}`}>{label}</Label><Input id={`catalog-${key}`} value={form[key]} onChange={(event) => update(key, key === 'stock_quantity' || key === 'stock_minimum' ? event.target.value.replace(',', '.') : event.target.value)} {...props} /></div>
  );
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold tracking-tight text-foreground">{t('title')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('description')}</p></div>{canSendMessages && <Button onClick={() => start()}><Plus className="size-4" /> {t('new')}</Button>}</div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_minmax(10rem,1fr)_10rem_10rem_11rem]">
      <div className="relative"><Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input aria-label={t('searchLabel')} placeholder={t('searchPlaceholder')} className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} maxLength={160} /></div>
      <Input aria-label={t('categoryFilter')} placeholder={t('categoryExact')} value={category} maxLength={120} onChange={(event) => { setCategory(event.target.value); setPage(1); }} />
      <select aria-label={t('typeFilter')} className={selectClass} value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}><option value="">{t('allTypes')}</option><option value="product">{t('products')}</option><option value="service">{t('services')}</option></select>
      <select aria-label={t('statusFilter')} className={selectClass} value={active} onChange={(event) => { setActive(event.target.value); setPage(1); }}><option value="">{t('allStatuses')}</option><option value="true">{t('activePlural')}</option><option value="false">{t('inactivePlural')}</option></select>
      <select aria-label={t('sort')} className={selectClass} value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="name">{t('name')}</option><option value="created_at">{t('createdAt')}</option><option value="price_minor">{t('price')}</option></select>
    </div>
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      {loading ? <p className="p-6 text-sm text-muted-foreground" role="status">{t('loading')}</p> : error ? <div role="alert" className="space-y-3 p-6 text-sm"><p>{error}</p><Button variant="outline" onClick={() => setRefresh((value) => value + 1)}>{t('retry')}</Button></div> : items.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{t('empty')}</p> : <ul className="divide-y divide-border">{items.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"><div className="min-w-0 flex-1"><p className="break-words font-medium text-foreground">{item.name} {!item.active && <span className="text-xs font-normal text-muted-foreground">· {t('inactive')}</span>}</p><p className="text-xs text-muted-foreground">{item.item_type === 'product' ? t('product') : t('service')}{item.category ? ` · ${item.category}` : ''}</p></div><span className="text-sm font-medium tabular-nums">{formatMoney(item.price_minor, item.currency)}</span>{canSendMessages && <div className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label={t('editNamed', { name: item.name })} onClick={() => start(item)}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon-sm" aria-label={t('duplicateNamed', { name: item.name })} disabled={duplicating !== null} onClick={() => void duplicate(item)}>{duplicating === item.id ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}</Button></div>}</li>)}</ul>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"><span>{t('pagination', { total, page, pages })}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>{t('previous')}</Button><Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>{t('next')}</Button></div></div>
    <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{editing ? t('edit') : t('new')}</DialogTitle><DialogDescription>{t('dialogDescription')}</DialogDescription></DialogHeader><form onSubmit={(event) => void save(event)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2"><div className="grid gap-2"><Label htmlFor="catalog-type">{t('type')}</Label><select id="catalog-type" className={selectClass} value={form.item_type} onChange={(event) => update('item_type', event.target.value as Form['item_type'])}><option value="product">{t('product')}</option><option value="service">{t('service')}</option></select></div>{field(t('name'), 'name', { required: true, maxLength: 160 })}{field(t('category'), 'category', { maxLength: 120 })}{field(t('internalCode'), 'internal_code', { maxLength: 120 })}{field(t('unit'), 'unit', { required: true, maxLength: 40 })}{field(t('price'), 'price', { required: true, inputMode: 'decimal', pattern: '[0-9]{1,14}([.,][0-9]{1,2})?', placeholder: '0,00' })}</div>
      <p className="text-xs text-muted-foreground">{t('currencyInfo', { currency: editing?.currency ?? defaultCurrency })}</p>
      <div className="grid gap-2"><Label htmlFor="catalog-description">{t('itemDescription')}</Label><Textarea id="catalog-description" maxLength={2000} value={form.description} onChange={(event) => update('description', event.target.value)} /></div>
      {form.item_type === 'product' ? <div className="grid gap-4 sm:grid-cols-2">{field('SKU', 'sku', { maxLength: 120 })}{field(t('barcode'), 'barcode', { maxLength: 120 })}{field(t('cost'), 'cost', { inputMode: 'decimal', pattern: '[0-9]{1,14}([.,][0-9]{1,2})?', placeholder: '0,00' })}<label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={form.stock_tracked} onChange={(event) => update('stock_tracked', event.target.checked)} />{t('trackStock')}</label>{form.stock_tracked && <>{field(t('stockQuantity'), 'stock_quantity', { required: true, inputMode: 'decimal', pattern: '[0-9]{1,9}([.][0-9]{1,3})?' })}{field(t('stockMinimum'), 'stock_minimum', { required: true, inputMode: 'decimal', pattern: '[0-9]{1,9}([.][0-9]{1,3})?' })}</>}</div> : field(t('duration'), 'duration_minutes', { type: 'number', min: 1, max: 10080, step: 1 })}
      {field(t('imageUrl'), 'image_url', { type: 'url', maxLength: 2048 })}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(event) => update('active', event.target.checked)} />{t('itemActive')}</label>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>{t('cancel')}</Button><Button type="submit" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />}{saving ? t('saving') : t('save')}</Button></div>
    </form></DialogContent></Dialog>
  </div>;
}
