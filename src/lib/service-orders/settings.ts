import { SERVICE_ORDER_STATUSES, type ServiceOrderStatus } from './validation';

export interface ServiceOrderSettings {
  warrantyDays: number;
  warrantyTerms: string;
  defaultChecklist: string[];
  statusLabels: Partial<Record<ServiceOrderStatus, string>>;
}

export const DEFAULT_SERVICE_ORDER_SETTINGS: ServiceOrderSettings = {
  warrantyDays: 0,
  warrantyTerms: '',
  defaultChecklist: ['Registrar fotos', 'Registrar acessórios', 'Testar equipamento', 'Emitir termo de entrega'],
  statusLabels: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normalizeChecklist(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const checklist: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > 160) return null;
    const title = item.trim();
    const key = title.toLocaleLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    checklist.push(title);
  }
  return checklist;
}

function normalizeStatusLabels(value: unknown): Partial<Record<ServiceOrderStatus, string>> | null {
  if (!isRecord(value)) return null;
  const labels: Partial<Record<ServiceOrderStatus, string>> = {};
  for (const [status, valueLabel] of Object.entries(value)) {
    if (!(SERVICE_ORDER_STATUSES as readonly string[]).includes(status)) return null;
    if (typeof valueLabel !== 'string' || valueLabel.trim().length > 60) return null;
    if (valueLabel.trim()) labels[status as ServiceOrderStatus] = valueLabel.trim();
  }
  return labels;
}

export function validateServiceOrderSettings(value: unknown): ServiceOrderSettings | null {
  if (!isRecord(value)) return null;
  const { warrantyDays, warrantyTerms } = value;
  const defaultChecklist = normalizeChecklist(value.defaultChecklist);
  const statusLabels = normalizeStatusLabels(value.statusLabels);
  if (
    typeof warrantyDays !== 'number' ||
    !Number.isInteger(warrantyDays) ||
    warrantyDays < 0 ||
    warrantyDays > 3650 ||
    typeof warrantyTerms !== 'string' ||
    warrantyTerms.length > 2000 ||
    !defaultChecklist ||
    !statusLabels
  ) {
    return null;
  }
  return { warrantyDays, warrantyTerms: warrantyTerms.trim(), defaultChecklist, statusLabels };
}

export function readServiceOrderSettings(value: unknown): ServiceOrderSettings {
  return validateServiceOrderSettings(value) ?? DEFAULT_SERVICE_ORDER_SETTINGS;
}
