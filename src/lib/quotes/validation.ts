const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const nullableUuid = (value: unknown) => value === null || isUuid(value);

export function validateQuote(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!isUuid(v.contact_id) || !nullableUuid(v.conversation_id) || !nullableUuid(v.deal_id)) return null;
  if (v.notes !== null && (typeof v.notes !== 'string' || v.notes.length > 4000)) return null;
  if (v.valid_until !== null && (typeof v.valid_until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.valid_until) || Number.isNaN(Date.parse(`${v.valid_until}T00:00:00Z`)) || new Date(`${v.valid_until}T00:00:00Z`).toISOString().slice(0, 10) !== v.valid_until)) return null;
  if (!Array.isArray(v.items) || v.items.length < 1 || v.items.length > 100) return null;
  for (const item of v.items) {
    if (!item || typeof item !== 'object' || !isUuid(item.catalog_item_id) || typeof item.quantity !== 'string' || !/^\d{1,9}(?:\.\d{1,3})?$/.test(item.quantity) || !/[1-9]/.test(item.quantity)) return null;
    if (item.unit_price_minor !== undefined && (typeof item.unit_price_minor !== 'string' || !/^\d{1,13}$/.test(item.unit_price_minor))) return null;
    if (item.discount_minor !== undefined && (typeof item.discount_minor !== 'string' || !/^\d{1,16}$/.test(item.discount_minor))) return null;
  }
  return { contact_id: v.contact_id, conversation_id: v.conversation_id as string | null, deal_id: v.deal_id as string | null, notes: v.notes as string | null, valid_until: v.valid_until as string | null, items: v.items };
}

export const quoteStatuses = ['sent','approved','rejected','expired','cancelled'] as const;
