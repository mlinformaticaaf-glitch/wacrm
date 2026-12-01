export interface ProtocolSettings {
  protocolTypes: string[];
  defaultDeadlineDays: number;
  numberingPrefix: string;
}

export const DEFAULT_PROTOCOL_SETTINGS: ProtocolSettings = {
  protocolTypes: ['Registro', 'Certidão', 'Autenticação'],
  defaultDeadlineDays: 7,
  numberingPrefix: 'PROT-',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normalizeProtocolTypes(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > 160) return null;
    const type = item.trim();
    const key = type.toLocaleLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    result.push(type);
  }
  return result;
}

export function validateProtocolSettings(value: unknown): ProtocolSettings | null {
  if (!isRecord(value)) return null;
  const protocolTypes = normalizeProtocolTypes(value.protocolTypes);
  const numberingPrefix = value.numberingPrefix;
  const defaultDeadlineDays = value.defaultDeadlineDays;
  if (
    !protocolTypes ||
    typeof numberingPrefix !== 'string' ||
    numberingPrefix.length > 20 ||
    !/^[A-Za-z0-9._-]*$/.test(numberingPrefix) ||
    typeof defaultDeadlineDays !== 'number' ||
    !Number.isInteger(defaultDeadlineDays) ||
    defaultDeadlineDays < 0 ||
    defaultDeadlineDays > 3650
  ) {
    return null;
  }
  return { protocolTypes, defaultDeadlineDays, numberingPrefix };
}

export function readProtocolSettings(value: unknown): ProtocolSettings {
  return validateProtocolSettings(value) ?? DEFAULT_PROTOCOL_SETTINGS;
}
