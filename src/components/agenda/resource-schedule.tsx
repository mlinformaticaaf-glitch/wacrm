'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type WindowRow = { weekday: number; start: string; end: string };
type Block = { id: string; starts_at: string; ends_at: string; reason: string | null };

export function ResourceSchedule({ resourceId }: { resourceId: string }) {
  const t = useTranslations('ResourceSchedule');
  const [enabled, setEnabled] = useState(false);
  const [windows, setWindows] = useState<WindowRow[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [timezone, setTimezone] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const base = `/api/agenda/resources/${encodeURIComponent(resourceId)}`;

  const load = useCallback(async () => {
    try {
      const [availability, blocked] = await Promise.all([fetch(`${base}/availability`), fetch(`${base}/blocks`)]);
      if (!availability.ok || !blocked.ok) throw new Error();
      const [a, b] = await Promise.all([availability.json(), blocked.json()]);
      setEnabled(a.enabled); setWindows(a.windows); setTimezone(a.timezone); setBlocks(b.blocks); setFailed(false); return true;
    } catch { setFailed(true); return false; } finally { setLoading(false); }
  }, [base]);
  // The effect starts a fetch; state changes happen when the request settles.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function request(path: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.error || t('saveError')); }
      if (await load()) toast.success(t('saved')); else toast.error(t('loadError'));
      return true;
    } catch (error) { toast.error(error instanceof Error ? error.message : t('saveError')); return false; }
    finally { setBusy(false); }
  }

  const weekdays = [t('sun'), t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat')];
  return <div className="space-y-4 rounded-lg border border-border p-3">
    <h3 className="text-sm font-semibold">{t('title')}</h3>
    {loading ? <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p> : failed ? <div role="alert" className="space-y-2 text-sm"><p>{t('loadError')}</p><Button type="button" variant="outline" size="sm" onClick={() => { setLoading(true); void load(); }}>{t('retry')}</Button></div> : <>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{t('enabled')}</label>
      <p className="text-xs text-muted-foreground">{t('timezoneHint', { timezone })}</p>
      {enabled && <div className="space-y-2">{windows.map((row, index) => <div key={index} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
        <select aria-label={t('weekday')} className="min-w-0 rounded-md border border-input bg-background px-1 text-sm" value={row.weekday} onChange={(e) => setWindows(windows.map((w, i) => i === index ? { ...w, weekday: Number(e.target.value) } : w))}>{weekdays.map((day, i) => <option key={day} value={i}>{day}</option>)}</select>
        <Input aria-label={t('startTime')} type="time" value={row.start} onChange={(e) => setWindows(windows.map((w, i) => i === index ? { ...w, start: e.target.value } : w))} />
        <Input aria-label={t('endTime')} type="time" value={row.end} onChange={(e) => setWindows(windows.map((w, i) => i === index ? { ...w, end: e.target.value } : w))} />
        <Button type="button" variant="ghost" size="sm" onClick={() => setWindows(windows.filter((_, i) => i !== index))}>{t('remove')}</Button>
      </div>)}<Button type="button" variant="outline" size="sm" onClick={() => setWindows([...windows, { weekday: 1, start: '09:00', end: '18:00' }])}>{t('addWindow')}</Button></div>}
      <Button type="button" disabled={busy} size="sm" onClick={() => void request('/availability', 'PUT', { enabled, windows })}>{t('saveHours')}</Button>
      <div className="space-y-2 border-t border-border pt-3"><h4 className="text-sm font-semibold">{t('blocks')}</h4><p className="text-xs text-muted-foreground">{t('localHint')}</p>
        {blocks.map((block) => <div key={block.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{new Date(block.starts_at).toLocaleString()} – {new Date(block.ends_at).toLocaleString()}{block.reason ? ` · ${block.reason}` : ''}</span><Button type="button" disabled={busy} size="sm" variant="ghost" onClick={() => void request(`/blocks/${encodeURIComponent(block.id)}`, 'DELETE')}>{t('remove')}</Button></div>)}
        <div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-xs">{t('blockStart')}<Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label><label className="grid gap-1 text-xs">{t('blockEnd')}<Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label></div>
        <Input aria-label={t('reason')} placeholder={t('reason')} value={reason} maxLength={250} onChange={(e) => setReason(e.target.value)} />
        <Button type="button" size="sm" variant="outline" disabled={busy || !start || !end} onClick={() => { const from = new Date(start); const to = new Date(end); if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) { toast.error(t('invalidRange')); return; } void request('/blocks', 'POST', { startsAt: from.toISOString(), endsAt: to.toISOString(), reason: reason.trim() || null }).then((ok) => { if (ok) { setStart(''); setEnd(''); setReason(''); } }); }}>{t('addBlock')}</Button>
      </div>
    </>}
  </div>;
}
