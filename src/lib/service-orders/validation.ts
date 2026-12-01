export const SERVICE_ORDER_STATUSES = [
  'received',
  'diagnosing',
  'awaiting_approval',
  'waiting_parts',
  'in_repair',
  'ready_for_pickup',
  'delivered',
  'cancelled',
] as const;

export const SERVICE_ORDER_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;

export type ServiceOrderStatus = (typeof SERVICE_ORDER_STATUSES)[number];
export type ServiceOrderPriority = (typeof SERVICE_ORDER_PRIORITIES)[number];

export interface ServiceOrderChecklistItem {
  title: string;
  completed: boolean;
  completed_at: string | null;
}

export interface ServiceOrderInput {
  contact_id: string;
  conversation_id: string | null;
  equipment: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  reported_issue: string;
  diagnosis: string | null;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  estimate_minor: string | null;
  due_at: string | null;
  owner_user_id: string | null;
  checklist?: ServiceOrderChecklistItem[];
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

export function validateServiceOrder(value: unknown): ServiceOrderInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const contactId = optionalUuid(input.contact_id);
  const conversationId = optionalUuid(input.conversation_id);
  const ownerUserId = optionalUuid(input.owner_user_id);
  const brand = optionalText(input.brand, 120);
  const model = optionalText(input.model, 120);
  const serialNumber = optionalText(input.serial_number, 120);
  const diagnosis = optionalText(input.diagnosis, 4000);
  const dueAt = optionalText(input.due_at, 40);
  const equipment = optionalText(input.equipment, 160);
  const reportedIssue = optionalText(input.reported_issue, 4000);
  let checklist: ServiceOrderChecklistItem[] | undefined;
  if (input.checklist !== undefined) {
    if (!Array.isArray(input.checklist) || input.checklist.length > 50) return null;
    checklist = [];
    for (const rawItem of input.checklist) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
      const item = rawItem as Record<string, unknown>;
      const title = optionalText(item.title, 160);
      if (!title || title === undefined || typeof item.completed !== 'boolean') return null;
      let completedAt: string | null = null;
      if (item.completed_at !== undefined && item.completed_at !== null && item.completed_at !== '') {
        if (typeof item.completed_at !== 'string' || !Number.isFinite(Date.parse(item.completed_at))) return null;
        completedAt = item.completed_at;
      }
      if (item.completed && !completedAt) completedAt = new Date().toISOString();
      if (!item.completed) completedAt = null;
      checklist.push({ title, completed: item.completed, completed_at: completedAt });
    }
  }

  if (
    !contactId ||
    contactId === undefined ||
    conversationId === undefined ||
    ownerUserId === undefined ||
    brand === undefined ||
    model === undefined ||
    serialNumber === undefined ||
    diagnosis === undefined ||
    dueAt === undefined ||
    !equipment ||
    equipment === undefined ||
    !reportedIssue ||
    reportedIssue === undefined ||
    typeof input.status !== 'string' ||
    !(SERVICE_ORDER_STATUSES as readonly string[]).includes(input.status) ||
    typeof input.priority !== 'string' ||
    !(SERVICE_ORDER_PRIORITIES as readonly string[]).includes(input.priority)
  ) {
    return null;
  }

  let estimateMinor: string | null = null;
  if (input.estimate_minor !== undefined && input.estimate_minor !== null && input.estimate_minor !== '') {
    if (
      typeof input.estimate_minor !== 'string' ||
      !/^\d{1,16}$/.test(input.estimate_minor) ||
      BigInt(input.estimate_minor) > BigInt('9000000000000000')
    ) {
      return null;
    }
    estimateMinor = input.estimate_minor;
  }

  if (dueAt && !Number.isFinite(Date.parse(dueAt))) return null;

  return {
    contact_id: contactId,
    conversation_id: conversationId,
    equipment,
    brand,
    model,
    serial_number: serialNumber,
    reported_issue: reportedIssue,
    diagnosis,
    status: input.status as ServiceOrderStatus,
    priority: input.priority as ServiceOrderPriority,
    estimate_minor: estimateMinor,
    due_at: dueAt,
    owner_user_id: ownerUserId,
    ...(checklist === undefined ? {} : { checklist }),
  };
}
