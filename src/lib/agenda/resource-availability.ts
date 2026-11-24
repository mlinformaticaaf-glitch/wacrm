export const isResourceUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function validateAvailability(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.enabled !== 'boolean' || !Array.isArray(input.windows) || input.windows.length > 100) return null;
  const windows: { weekday: number; start: string; end: string }[] = [];
  for (const raw of input.windows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const w = raw as Record<string, unknown>;
    if (!Number.isInteger(w.weekday) || Number(w.weekday) < 0 || Number(w.weekday) > 6 ||
      typeof w.start !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(w.start) ||
      typeof w.end !== 'string' || !/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(w.end) || w.start >= w.end) return null;
    windows.push({ weekday: Number(w.weekday), start: w.start, end: w.end });
  }
  for (let i = 0; i < windows.length; i++) for (let j = i + 1; j < windows.length; j++) {
    const a = windows[i]; const b = windows[j];
    if (a.weekday === b.weekday && a.start < b.end && b.start < a.end) return null;
  }
  return { enabled: input.enabled, windows };
}

export function validateResourceBlock(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const instant = (v: unknown): string | null => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(v)) return null;
    const [year, month, day] = v.slice(0, 10).split('-').map(Number);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (year < 1000 || calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
    const parsed = new Date(v);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  };
  const startsAt = instant(input.startsAt); const endsAt = instant(input.endsAt);
  if (!startsAt || !endsAt || endsAt <= startsAt || (input.reason != null && (typeof input.reason !== 'string' || input.reason.length > 500))) return null;
  return { startsAt, endsAt, reason: typeof input.reason === 'string' ? input.reason.trim() || null : null };
}
