export const PROTOCOL_STATUSES = [
  'received',
  'document_check',
  'requirement_sent',
  'waiting_customer',
  'processing',
  'ready_for_pickup',
  'completed',
  'archived',
  'cancelled',
] as const;

export type ProtocolStatus = (typeof PROTOCOL_STATUSES)[number];

export interface ProtocolInput {
  contact_id: string;
  conversation_id: string | null;
  protocol_number: string | null;
  act_type: string;
  interested_party: string | null;
  required_documents: string[];
  notes: string | null;
  status: ProtocolStatus;
  due_at: string | null;
  fee_minor: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) return undefined;
  return value.trim() || null;
}

function optionalUuid(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value : undefined;
}

export function validateProtocol(value: unknown): ProtocolInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const contactId = optionalUuid(input.contact_id);
  const conversationId = optionalUuid(input.conversation_id);
  const protocolNumber = optionalText(input.protocol_number, 80);
  const actType = optionalText(input.act_type, 160);
  const interestedParty = optionalText(input.interested_party, 160);
  const notes = optionalText(input.notes, 4000);
  const dueAt = optionalText(input.due_at, 40);

  if (
    !contactId ||
    contactId === undefined ||
    conversationId === undefined ||
    protocolNumber === undefined ||
    !actType ||
    actType === undefined ||
    interestedParty === undefined ||
    notes === undefined ||
    dueAt === undefined ||
    typeof input.status !== 'string' ||
    !(PROTOCOL_STATUSES as readonly string[]).includes(input.status) ||
    !Array.isArray(input.required_documents) ||
    input.required_documents.length > 50 ||
    input.required_documents.some((item) => typeof item !== 'string' || !item.trim() || item.trim().length > 160)
  ) {
    return null;
  }

  let feeMinor: string | null = null;
  if (input.fee_minor !== undefined && input.fee_minor !== null && input.fee_minor !== '') {
    if (
      typeof input.fee_minor !== 'string' ||
      !/^\d{1,16}$/.test(input.fee_minor) ||
      BigInt(input.fee_minor) > BigInt('9000000000000000')
    ) {
      return null;
    }
    feeMinor = input.fee_minor;
  }
  if (dueAt && !Number.isFinite(Date.parse(dueAt))) return null;

  return {
    contact_id: contactId,
    conversation_id: conversationId,
    protocol_number: protocolNumber,
    act_type: actType,
    interested_party: interestedParty,
    required_documents: input.required_documents.map((item) => item.trim()),
    notes,
    status: input.status as ProtocolStatus,
    due_at: dueAt,
    fee_minor: feeMinor,
  };
}
