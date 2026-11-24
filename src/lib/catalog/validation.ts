/** Parse decimal text into hundredths without passing through floating point. */
export function parseMinorUnits(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{1,14}(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  const minor = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return minor <= BigInt('9000000000000000') ? minor.toString() : null;
}

const optionalFields = { description: 2000, category: 120, internal_code: 120, sku: 120, barcode: 120, image_url: 2048 } as const;

export function validateCatalogItem(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.item_type !== 'product' && raw.item_type !== 'service') return null;
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 160) return null;
  if (typeof raw.unit !== 'string' || !raw.unit.trim() || raw.unit.trim().length > 40) return null;
  const price = parseMinorUnits(raw.price);
  if (price === null) return null;
  const cost = raw.cost == null || raw.cost === '' ? null : parseMinorUnits(raw.cost);
  if (raw.cost != null && raw.cost !== '' && cost === null) return null;
  if (typeof raw.active !== 'boolean' || typeof raw.stock_tracked !== 'boolean') return null;
  const optional: Record<string, string | null> = {};
  for (const [key, max] of Object.entries(optionalFields)) {
    const field = raw[key];
    if (field != null && (typeof field !== 'string' || field.length > max)) return null;
    optional[key] = typeof field === 'string' ? field.trim() || null : null;
  }
  const stock = (v: unknown) => typeof v === 'string' && /^\d{1,9}(?:\.\d{1,3})?$/.test(v);
  if (!stock(raw.stock_quantity) || !stock(raw.stock_minimum)) return null;
  if (raw.duration_minutes != null && (!Number.isInteger(raw.duration_minutes) || (raw.duration_minutes as number) < 1 || (raw.duration_minutes as number) > 10080)) return null;
  if (raw.item_type === 'service' && (raw.stock_tracked || optional.sku || optional.barcode || cost !== null)) return null;
  return {
    item_type: raw.item_type, name: raw.name.trim(), unit: raw.unit.trim(), ...optional,
    price_minor: price, cost_minor: cost, stock_tracked: raw.stock_tracked,
    stock_quantity: raw.stock_quantity as string, stock_minimum: raw.stock_minimum as string,
    duration_minutes: raw.duration_minutes ?? null, active: raw.active,
  };
}
