export const FINANCE_DIRECTIONS = ['income', 'expense'] as const;
export const FINANCE_STATUSES = ['pending', 'paid', 'cancelled'] as const;

export type FinanceDirection = (typeof FINANCE_DIRECTIONS)[number];
export type FinanceStatus = (typeof FINANCE_STATUSES)[number];

export interface FinanceEntryInput {
  contact_id: string | null;
  direction: FinanceDirection;
  description: string;
  category: string | null;
  amount_minor: string;
  status: FinanceStatus;
  due_at: string | null;
  paid_at: string | null;
  payment_method: string | null;
  notes: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) return undefined;
  return value.trim() || null;
}

function optionalDate(value: unknown): string | null | undefined {
  const date = optionalText(value, 40);
  if (date === undefined || (date && !Number.isFinite(Date.parse(date)))) return undefined;
  return date;
}

export function validateFinanceEntry(value: unknown): FinanceEntryInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const contactId = input.contact_id === undefined || input.contact_id === null || input.contact_id === ''
    ? null
    : typeof input.contact_id === 'string' && UUID_PATTERN.test(input.contact_id)
      ? input.contact_id
      : undefined;
  const description = optionalText(input.description, 240);
  const category = optionalText(input.category, 80);
  const paymentMethod = optionalText(input.payment_method, 80);
  const notes = optionalText(input.notes, 2000);
  const dueAt = optionalDate(input.due_at);
  const paidAt = optionalDate(input.paid_at);
  if (
    contactId === undefined ||
    !description ||
    description === undefined ||
    category === undefined ||
    paymentMethod === undefined ||
    notes === undefined ||
    dueAt === undefined ||
    paidAt === undefined ||
    typeof input.direction !== 'string' ||
    !(FINANCE_DIRECTIONS as readonly string[]).includes(input.direction) ||
    typeof input.status !== 'string' ||
    !(FINANCE_STATUSES as readonly string[]).includes(input.status) ||
    typeof input.amount_minor !== 'string' ||
    !/^[1-9]\d{0,15}$/.test(input.amount_minor) ||
    BigInt(input.amount_minor) > BigInt('9000000000000000')
  ) {
    return null;
  }
  return {
    contact_id: contactId,
    direction: input.direction as FinanceDirection,
    description,
    category,
    amount_minor: input.amount_minor,
    status: input.status as FinanceStatus,
    due_at: dueAt,
    paid_at: input.status === 'paid' ? paidAt ?? new Date().toISOString() : null,
    payment_method: paymentMethod,
    notes,
  };
}
