export const BUSINESS_SEGMENTS = ['retail', 'clinic', 'services', 'repair', 'beauty', 'mixed', 'custom'] as const;
export type BusinessSegment = (typeof BUSINESS_SEGMENTS)[number];
export function isBusinessSegment(value: unknown): value is BusinessSegment {
  return typeof value === 'string' && (BUSINESS_SEGMENTS as readonly string[]).includes(value);
}
/** Translation keys, not domain names: database structures stay unchanged. */
export function businessNavigationLabel(segment: BusinessSegment | null, labelKey: string): string {
  return labelKey === 'contacts' && segment === 'clinic' ? 'patients' : labelKey;
}

const limits = { legal_name: 160, tax_id: 32, description: 2000, phone: 40, email: 254, address: 500 } as const;

export function validateBusinessSettings(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.segment !== 'string' || !(BUSINESS_SEGMENTS as readonly string[]).includes(input.segment)) return null;
  if (typeof input.timezone !== 'string' || input.timezone.length > 100) return null;
  try { new Intl.DateTimeFormat('en', { timeZone: input.timezone }); } catch { return null; }
  const result: Record<string, string | null> = { segment: input.segment, timezone: input.timezone };
  for (const [key, max] of Object.entries(limits)) {
    const field = input[key];
    if (field != null && (typeof field !== 'string' || field.length > max)) return null;
    result[key] = typeof field === 'string' ? field.trim() || null : null;
  }
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) return null;
  return result;
}
