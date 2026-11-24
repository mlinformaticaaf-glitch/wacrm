'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import type { Appointment, AppointmentStatus, Contact, MessageTemplate, ScheduledMessage } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ResourceSchedule } from './resource-schedule';

export type ContactOption = Pick<Contact, 'id' | 'name' | 'phone' | 'avatar_url'>;
export type TemplateOption = Pick<MessageTemplate, 'id' | 'name' | 'language' | 'body_text' | 'status'>;
export type HydratedAppointment = Appointment & { resource_id?: string | null; service_id?: string | null; service_name_snapshot?: string | null; service_price_minor_snapshot?: number | string | null; service_duration_minutes_snapshot?: number | null; contact?: ContactOption; scheduled_messages?: ScheduledMessage[] };
type ServiceOption = { id: string; name: string; duration_minutes: number | null; price_minor: number | string; currency: string };
type FormState = {
  title: string;
  contactId: string;
  resourceId: string;
  serviceId: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  status: AppointmentStatus;
  reminderEnabled: boolean;
  messageType: 'text' | 'template';
  reminderDate: string;
  reminderTime: string;
  contentText: string;
  templateId: string;
};

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function combineLocal(date: string, time: string) {
  return new Date(`${date}T${time}:00`);
}

function emptyForm(day: Date): FormState {
  const start = new Date(day);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start);
  end.setHours(10);
  const reminder = new Date(start);
  reminder.setDate(reminder.getDate() - 1);
  return {
    title: '',
    contactId: '',
    resourceId: '',
    serviceId: '',
    date: dateKey(start),
    startTime: '09:00',
    endTime: '10:00',
    location: '',
    notes: '',
    status: 'scheduled',
    reminderEnabled: false,
    messageType: 'template',
    reminderDate: dateKey(reminder),
    reminderTime: '09:00',
    contentText: '',
    templateId: '',
  };
}


export function AppointmentSheet({ editing, day, contacts, templates, onClose, onSaved, initialContactId, lockContact = false }: {
  editing: HydratedAppointment | null;
  day: Date;
  contacts: ContactOption[];
  templates: TemplateOption[];
  onClose: () => void;
  onSaved: (date: string) => void | Promise<void>;
  initialContactId?: string;
  lockContact?: boolean;
}) {
  const t = useTranslations('Agenda');
  const tr = useTranslations('AgendaResources');
  const tz = useTranslations('ResourceSchedule');
  const ts = useTranslations('AgendaServices');
  const { canEditSettings } = useAuth();
  const [resources, setResources] = useState<{ id: string; name: string; active: boolean }[]>([]);
  const [resourceError, setResourceError] = useState(false);
  const [resourceName, setResourceName] = useState('');
  const [addingResource, setAddingResource] = useState(false);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceError, setServiceError] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const [selectedService, setSelectedService] = useState<{ id: string; name: string } | null>(() => editing?.service_id ? { id: editing.service_id, name: editing.service_name_snapshot ?? '' } : null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/agenda/resources', { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((body) => setResources(body.resources))
      .catch(() => { if (!controller.signal.aborted) setResourceError(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ type: 'service', active: 'true', limit: '100', search: serviceSearch });
      fetch(`/api/catalog?${query}`, { signal: controller.signal })
        .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
        .then((body) => { setServices((body.items as ServiceOption[]).filter((item) => item.currency === 'BRL')); setServiceError(false); })
        .catch(() => { if (!controller.signal.aborted) setServiceError(true); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [serviceSearch]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(() => {
    if (!editing) return { ...emptyForm(day), contactId: initialContactId ?? '' };
    const start = new Date(editing.starts_at);
    const end = new Date(editing.ends_at);
    const reminder = editing.scheduled_messages?.find((item) => item.status === 'pending');
    const reminderAt = reminder ? new Date(reminder.scheduled_at) : new Date(start.getTime() - 86_400_000);
    const template = templates.find((item) => item.name === reminder?.template_name && item.language === reminder?.template_language);
    return {
      title: editing.title, contactId: editing.contact_id, resourceId: editing.resource_id ?? '', serviceId: editing.service_id ?? '', date: dateKey(start),
      startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
      endTime: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
      location: editing.location ?? '', notes: editing.notes ?? '', status: editing.status,
      reminderEnabled: !!reminder, messageType: reminder?.message_type ?? 'template',
      reminderDate: dateKey(reminderAt), reminderTime: `${pad(reminderAt.getHours())}:${pad(reminderAt.getMinutes())}`,
      contentText: reminder?.content_text ?? '', templateId: template?.id ?? '',
    };
  });
  async function saveAppointment() {
    setSaving(true);
    try {
    const start = combineLocal(form.date, form.startTime);
    const end = combineLocal(form.date, form.endTime);
    const selectedTemplate = templates.find((item) => item.id === form.templateId);
    const payload = {
      title: form.title,
      contactId: form.contactId,
      resourceId: form.resourceId || null,
      serviceId: form.serviceId || null,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      location: form.location,
      notes: form.notes,
      status: form.status,
      reminder: {
        enabled: form.reminderEnabled,
        messageType: form.messageType,
        scheduledAt: combineLocal(form.reminderDate, form.reminderTime).toISOString(),
        contentText: form.contentText,
        templateName: selectedTemplate?.name ?? null,
        templateLanguage: selectedTemplate?.language ?? 'pt_BR',
      },
    };

      const response = await fetch(editing ? `/api/agenda/${editing.id}` : '/api/agenda', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t('saveFailed'));
      toast.success(editing ? t('updated') : t('created'));
      onClose();
      await onSaved(form.date);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function addResource() {
    if (!resourceName.trim()) return;
    setAddingResource(true);
    try {
      const response = await fetch('/api/agenda/resources', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: resourceName }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setResources((items) => [...items, body.resource]);
      setForm((current) => ({ ...current, resourceId: body.resource.id }));
      setResourceName('');
    } catch { toast.error(tr('saveError')); } finally { setAddingResource(false); }
  }

  return (
      <Sheet open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
        <SheetContent side="right" className="w-full max-w-xl gap-0 overflow-hidden sm:max-w-xl">
          <SheetHeader className="border-b border-border px-5 py-4 pr-14">
            <SheetTitle>{editing ? t('editAppointment') : t('newAppointment')}</SheetTitle>
            <SheetDescription>{t('formDescription')}</SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <Field label={t('appointmentTitle')} required>
              <Input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder={t('titlePlaceholder')}
                className="h-11"
              />
            </Field>

            <Field label={t('contact')} required>
              <Select disabled={lockContact} value={form.contactId} onValueChange={(value) => setForm({ ...form, contactId: value ?? '' })}>
                <SelectTrigger className="h-11 w-full">
                  <SelectValue placeholder={t('selectContact')} />
                </SelectTrigger>
                <SelectContent>
                  {contacts.map((contact) => (
                    <SelectItem key={contact.id} value={contact.id}>
                      {contact.name || contact.phone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label={ts('service')}>
              <Input type="search" aria-label={ts('search')} placeholder={ts('search')} maxLength={160} value={serviceSearch} onChange={(event) => setServiceSearch(event.target.value)} />
              <select aria-label={ts('service')} disabled={serviceError} value={form.serviceId} onChange={(event) => {
                const serviceId = event.target.value;
                const service = services.find((item) => item.id === serviceId);
                setSelectedService(service ? { id: service.id, name: service.name } : null);
                setForm((current) => {
                  const next = { ...current, serviceId };
                  if (service?.duration_minutes && current.date && current.startTime) {
                    const start = combineLocal(current.date, current.startTime);
                    const end = new Date(start.getTime() + service.duration_minutes * 60_000);
                    if (!Number.isNaN(end.getTime()) && dateKey(end) === current.date) next.endTime = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
                  }
                  return next;
                });
              }} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{ts('none')}</option>
                {selectedService && !services.some((item) => item.id === selectedService.id) && <option value={selectedService.id}>{selectedService.name || ts('historical')}</option>}
                {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
              </select>
              {serviceError && <p role="alert" className="text-sm text-destructive">{ts('loadError')}</p>}
              {!serviceError && services.length === 100 && <p className="text-xs text-muted-foreground">{ts('limit')}</p>}
              {form.serviceId && <p className="text-xs text-muted-foreground">{ts('snapshotHint')}</p>}
            </Field>

            <Field label={tr('professional')}>
              <select aria-label={tr('professional')} disabled={resourceError} value={form.resourceId} onChange={(event) => setForm({ ...form, resourceId: event.target.value })} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">{tr('none')}</option>
                {resources.filter((resource) => resource.active || resource.id === form.resourceId).map((resource) => <option key={resource.id} value={resource.id}>{resource.name}</option>)}
              </select>
              {resourceError && <p role="alert" className="text-sm text-destructive">{tr('loadError')}</p>}
              {canEditSettings && !resourceError && <div className="mt-2 flex gap-2"><Input aria-label={tr('newName')} maxLength={120} value={resourceName} onChange={(event) => setResourceName(event.target.value)} placeholder={tr('newName')} /><Button type="button" variant="outline" disabled={addingResource || !resourceName.trim()} onClick={() => void addResource()}>{tr('add')}</Button></div>}
            </Field>

            {canEditSettings && form.resourceId && <ResourceSchedule key={form.resourceId} resourceId={form.resourceId} />}

            <div className="grid gap-4 sm:grid-cols-[1fr_8rem_8rem]">
              <Field label={t('date')} required>
                <Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} className="h-11" />
              </Field>
              <Field label={t('start')} required>
                <Input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} className="h-11" />
              </Field>
              <Field label={t('end')} required>
                <Input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} className="h-11" />
              </Field>
            </div>

            <p className="text-xs text-muted-foreground">{tz('appointmentLocalHint')}</p>

            <Field label={t('location')}>
              <Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder={t('locationPlaceholder')} className="h-11" />
            </Field>

            <Field label={t('notes')}>
              <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder={t('notesPlaceholder')} className="min-h-24 resize-none" />
            </Field>

            {editing ? (
              <Field label={t('statusLabel')}>
                <Select value={form.status} onValueChange={(value) => setForm({ ...form, status: value as AppointmentStatus })}>
                  <SelectTrigger className="h-11 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(['scheduled', 'completed', 'cancelled', 'no_show'] as const).map((status) => (
                      <SelectItem key={status} value={status}>{t(`status.${status}`)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}

            <section className="rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/10">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Label htmlFor="reminder-enabled" className="text-sm font-semibold text-foreground">{t('automaticMessage')}</Label>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('automaticMessageHint')}</p>
                </div>
                <Switch id="reminder-enabled" checked={form.reminderEnabled} onCheckedChange={(checked) => setForm({ ...form, reminderEnabled: checked })} />
              </div>

              {form.reminderEnabled ? (
                <div className="mt-5 space-y-4 border-t border-border pt-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t('sendDate')} required>
                      <Input type="date" value={form.reminderDate} onChange={(event) => setForm({ ...form, reminderDate: event.target.value })} className="h-11 bg-background" />
                    </Field>
                    <Field label={t('sendTime')} required>
                      <Input type="time" value={form.reminderTime} onChange={(event) => setForm({ ...form, reminderTime: event.target.value })} className="h-11 bg-background" />
                    </Field>
                  </div>

                  <Field label={t('messageType')}>
                    <Select value={form.messageType} onValueChange={(value) => setForm({ ...form, messageType: value as 'text' | 'template' })}>
                      <SelectTrigger className="h-11 w-full bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="template">{t('approvedTemplate')}</SelectItem>
                        <SelectItem value="text">{t('freeText')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  {form.messageType === 'template' ? (
                    <Field label={t('template')} required>
                      <Select value={form.templateId} onValueChange={(value) => setForm({ ...form, templateId: value ?? '' })}>
                        <SelectTrigger className="h-11 w-full bg-background"><SelectValue placeholder={t('selectTemplate')} /></SelectTrigger>
                        <SelectContent>
                          {templates.map((template) => (
                            <SelectItem key={template.id} value={template.id}>{template.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {templates.length === 0 ? <p className="mt-2 text-xs text-amber-400">{t('noTemplates')}</p> : null}
                    </Field>
                  ) : (
                    <Field label={t('message')} required>
                      <Textarea value={form.contentText} onChange={(event) => setForm({ ...form, contentText: event.target.value })} placeholder={t('messagePlaceholder')} className="min-h-28 resize-none bg-background" />
                      <p className="mt-2 text-xs leading-5 text-amber-400">{t('sessionWarning')}</p>
                    </Field>
                  )}
                </div>
              ) : null}
            </section>
          </div>

          <SheetFooter className="border-t border-border bg-card px-5 py-4 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-11" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
            <Button className="h-11" onClick={() => void saveAppointment()} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {saving ? t('saving') : t('save')}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <Label className="text-sm text-foreground">
        {label}{required ? <span className="ml-1 text-primary">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

