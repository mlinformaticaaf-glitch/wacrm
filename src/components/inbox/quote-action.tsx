'use client';

import { useCallback, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { useEnabledModule } from '@/hooks/use-business-config';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Item = { id: string; name: string; unit: string; price_minor: number; currency: string };
type Line = { catalog_item_id: string; name: string; quantity: string; unit_price_minor: string; discount_minor: string };
type Quote = { id: string; status: string; contact_name_snapshot: string | null; notes: string | null; valid_until: string | null; total_minor: number | string; deal_id: string | null; items: (Line & { subtotal_minor: number | string })[] };
type DealOption = { id: string; title: string };
const money = (value: number | string) => { const text = String(value).padStart(3, '0'); return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).formatToParts(BigInt(text.slice(0, -2))).map((part) => part.type === 'fraction' ? text.slice(-2) : part.value).join(''); };
const decimal = (minor: number | string) => { const text = String(minor).padStart(3, '0'); return `${text.slice(0, -2)},${text.slice(-2)}`; };
const minorUnits = (value: string) => { if (!/^\d{1,11}(?:[,.]\d{1,2})?$/.test(value)) return null; const [whole, fraction = ''] = value.replace(',', '.').split('.'); return (BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'))).toString(); };

export function QuoteAction({ contactId, conversationId, sessionExpired, onSend }: { contactId: string; conversationId: string; sessionExpired: boolean; onSend: (text: string) => Promise<boolean> }) {
  const { canSendMessages, accountId } = useAuth();
  const catalogEnabled = useEnabledModule('catalog');
  const [open, setOpen] = useState(false);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [catalog, setCatalog] = useState<Item[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [deals, setDeals] = useState<DealOption[]>([]);
  const [dealId, setDealId] = useState('');
  const [editing, setEditing] = useState<Quote | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [duplicating, setDuplicating] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [q, c, dealResult] = await Promise.all([fetch(`/api/quotes?conversation_id=${encodeURIComponent(conversationId)}`), fetch('/api/catalog?active=true&limit=100'), createClient().from('deals').select('id,title').eq('account_id', accountId ?? '').eq('contact_id', contactId).or(`conversation_id.is.null,conversation_id.eq.${conversationId}`).order('created_at', { ascending: false }).limit(100)]);
      if (!q.ok || !c.ok) throw new Error('Não foi possível carregar os orçamentos e o catálogo.');
      if (dealResult.error) throw new Error('Não foi possível carregar as oportunidades.');
      const [qb, cb] = await Promise.all([q.json(), c.json()]);
      setQuotes(qb.quotes); setCatalog(cb.items.filter((item: Item) => item.currency === 'BRL')); setDeals(dealResult.data ?? []);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Falha ao carregar.'); }
    finally { setLoading(false); }
  }, [accountId, contactId, conversationId]);

  if (!canSendMessages || !catalogEnabled) return null;
  const preview = lines.reduce<bigint | null>((sum, line) => {
    const price = minorUnits(line.unit_price_minor); const discount = minorUnits(line.discount_minor);
    const quantity = line.quantity.replace(',', '.');
    if (sum === null || price === null || discount === null || !/^\d{1,9}(?:\.\d{1,3})?$/.test(quantity)) return null;
    const [whole, fraction = ''] = quantity.split('.');
    const thousandths = BigInt(whole) * BigInt(1000) + BigInt(fraction.padEnd(3, '0'));
    const subtotal = (thousandths * BigInt(price) + BigInt(500)) / BigInt(1000) - BigInt(discount);
    return thousandths > 0 && subtotal >= 0 ? sum + subtotal : null;
  }, BigInt(0));
  const start = (quote?: Quote) => { setEditing(quote ?? null); setLines(quote?.items.map((i) => ({ ...i, unit_price_minor: decimal(i.unit_price_minor), discount_minor: decimal(i.discount_minor), quantity: String(i.quantity) })) ?? []); setNotes(quote?.notes ?? ''); setValidUntil(quote?.valid_until ?? ''); setDealId(quote?.deal_id ?? ''); };
  async function save() {
    if (!lines.length) { toast.error('Adicione pelo menos um item.'); return; }
    if (lines.some((line) => minorUnits(line.unit_price_minor) === null || minorUnits(line.discount_minor) === null)) { toast.error('Informe valores válidos para preço e desconto.'); return; }
    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/quotes/${editing.id}` : '/api/quotes', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact_id: contactId, conversation_id: conversationId, deal_id: dealId || null, notes: notes || null, valid_until: validUntil || null, items: lines.map(({ catalog_item_id, quantity, unit_price_minor, discount_minor }) => ({ catalog_item_id, quantity: quantity.replace(',', '.'), unit_price_minor: minorUnits(unit_price_minor), discount_minor: minorUnits(discount_minor) })) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Não foi possível salvar.');
      toast.success('Orçamento salvo.'); start(); await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Falha ao salvar.'); } finally { setSaving(false); }
  }
  async function status(id: string, next: string) {
    try { const response = await fetch(`/api/quotes/${id}/status`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }) }); if (!response.ok) throw new Error(); await load(); } catch { toast.error('Não foi possível alterar o status.'); }
  }
  async function searchCatalog() {
    try {
      const response = await fetch(`/api/catalog?active=true&limit=100&search=${encodeURIComponent(catalogSearch)}`);
      if (!response.ok) throw new Error();
      const body = await response.json(); setCatalog(body.items.filter((item: Item) => item.currency === 'BRL'));
    } catch { toast.error('Não foi possível pesquisar o catálogo.'); }
  }
  async function duplicate(id: string) {
    setDuplicating(id);
    try {
      const response = await fetch(`/api/quotes/${id}/duplicate`, { method: 'POST' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Não foi possível duplicar o orçamento.');
      toast.success('Orçamento duplicado como rascunho.');
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível duplicar o orçamento.'); }
    finally { setDuplicating(null); }
  }
  async function share(q: Quote) {
    const text = `Orçamento\n${q.items.map((i) => `${i.name} × ${i.quantity}: ${money(i.subtotal_minor)}`).join('\n')}\nTotal: ${money(q.total_minor)}${q.valid_until ? `\nValidade: ${q.valid_until}` : ''}${q.notes ? `\n${q.notes}` : ''}`;
    setSharing(true);
    try { if (await onSend(text)) { if (q.status === 'draft') await status(q.id, 'sent'); setOpen(false); } }
    finally { setSharing(false); }
  }
  function printQuote(q: Quote) {
    const win = window.open('', '_blank');
    if (!win) { toast.error('Permita pop-ups para imprimir o orçamento.'); return; }
    win.document.title = 'Orçamento';
    const heading = win.document.createElement('h1'); heading.textContent = 'Orçamento'; win.document.body.append(heading);
    if (q.contact_name_snapshot) { const customer = win.document.createElement('p'); customer.textContent = `Cliente: ${q.contact_name_snapshot}`; win.document.body.append(customer); }
    for (const line of q.items) { const row = win.document.createElement('p'); row.textContent = `${line.name} × ${line.quantity} — ${money(line.subtotal_minor)}`; win.document.body.append(row); }
    const total = win.document.createElement('strong'); total.textContent = `Total: ${money(q.total_minor)}`; win.document.body.append(total);
    if (q.valid_until) { const validity = win.document.createElement('p'); validity.textContent = `Validade: ${q.valid_until}`; win.document.body.append(validity); }
    if (q.notes) { const note = win.document.createElement('p'); note.textContent = q.notes; win.document.body.append(note); }
    win.document.close(); win.focus(); win.print();
  }
  return <>
    <button type="button" title="Orçamentos" aria-label="Orçamentos" onClick={() => { setOpen(true); start(); void load(); }} className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"><FileText className="size-4" /></button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>Orçamentos</DialogTitle><DialogDescription>Crie e acompanhe orçamentos desta conversa.</DialogDescription></DialogHeader>
      {loading ? <Loader2 className="size-5 animate-spin" /> : <div className="space-y-5">
        {quotes.map((q) => <div key={q.id} className="space-y-2 rounded-lg border border-border p-3"><div className="flex justify-between gap-2"><span className="text-sm font-medium">{money(q.total_minor)}</span><span className="text-xs text-muted-foreground">{({ draft: 'Rascunho', sent: 'Enviado', approved: 'Aprovado', rejected: 'Rejeitado', expired: 'Expirado', cancelled: 'Cancelado' } as Record<string, string>)[q.status] ?? q.status}</span></div><div className="flex flex-wrap gap-2">{q.status === 'draft' && <Button size="sm" variant="outline" onClick={() => start(q)}>Editar</Button>}{q.status === 'sent' && <><Button size="sm" variant="outline" onClick={() => void status(q.id, 'approved')}>Aprovar</Button><Button size="sm" variant="outline" onClick={() => void status(q.id, 'rejected')}>Rejeitar</Button></>}<Button size="sm" variant="outline" disabled={duplicating !== null} onClick={() => void duplicate(q.id)}>{duplicating === q.id ? 'Duplicando…' : 'Duplicar'}</Button><Button size="sm" variant="outline" onClick={() => printQuote(q)}>Imprimir / PDF</Button><Button size="sm" variant="outline" disabled={sessionExpired || sharing} title={sessionExpired ? 'A janela de atendimento expirou. Use um modelo aprovado.' : undefined} onClick={() => void share(q)}>{sharing ? 'Enviando…' : 'Enviar resumo'}</Button></div></div>)}
        <div className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">{editing ? 'Editar rascunho' : 'Novo orçamento'}</h3><label className="grid gap-1 text-sm">Pesquisar catálogo<div className="flex gap-2"><Input value={catalogSearch} onChange={(e) => setCatalogSearch(e.target.value)} maxLength={160} /><Button variant="outline" onClick={() => void searchCatalog()}>Pesquisar</Button></div></label><label className="grid gap-1 text-sm">Adicionar item<select className="h-9 rounded-md border border-input bg-background px-2" value="" onChange={(e) => { const item = catalog.find((i) => i.id === e.target.value); if (item && !lines.some((line) => line.catalog_item_id === item.id)) setLines([...lines, { catalog_item_id: item.id, name: item.name, quantity: '1', unit_price_minor: decimal(item.price_minor), discount_minor: '0,00' }]); }}><option value="">Selecione um produto ou serviço</option>{catalog.map((item) => <option key={item.id} value={item.id}>{item.name} — {money(item.price_minor)}</option>)}</select></label>
          {lines.map((line, index) => <div key={line.catalog_item_id} className="space-y-2 rounded-md border border-border p-2"><div className="flex items-center justify-between"><span className="text-sm font-medium">{line.name}</span><Button size="sm" variant="ghost" onClick={() => setLines(lines.filter((_, i) => i !== index))}>Remover</Button></div><div className="grid gap-2 sm:grid-cols-3">{([['quantity','Quantidade'],['unit_price_minor','Preço unitário (R$)'],['discount_minor','Desconto (R$)']] as const).map(([key,label]) => <label key={key} className="grid gap-1 text-xs">{label}<Input inputMode="decimal" value={line[key]} onChange={(e) => setLines(lines.map((l, i) => i === index ? { ...l, [key]: e.target.value } : l))} /></label>)}</div></div>)}
          {lines.length > 0 && <p className="text-sm font-medium">Total: {preview === null ? 'Confira os valores' : money(preview.toString())}</p>}
          <label className="grid gap-1 text-sm">Oportunidade (opcional)<select className="h-9 rounded-md border border-input bg-background px-2" value={dealId} onChange={(e) => setDealId(e.target.value)}><option value="">Nenhuma</option>{deals.map((deal) => <option key={deal.id} value={deal.id}>{deal.title}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Validade<Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label><label className="grid gap-1 text-sm">Observações<Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label><div className="flex gap-2"><Button disabled={saving} onClick={() => void save()}>{saving ? 'Salvando…' : 'Salvar orçamento'}</Button>{editing && <Button variant="outline" onClick={() => start()}>Cancelar edição</Button>}</div>
        </div>
      </div>}
    </DialogContent></Dialog>
  </>;
}
