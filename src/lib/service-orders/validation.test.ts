import { describe, expect, it } from 'vitest';
import { validateServiceOrder } from './validation';

const validInput = {
  contact_id: '13b0bc58-51da-4a14-9dc8-512e298f5ed1',
  conversation_id: null,
  equipment: 'Notebook',
  brand: 'Acer',
  model: 'Aspire',
  serial_number: '',
  reported_issue: 'Não liga',
  diagnosis: '',
  status: 'received',
  priority: 'normal',
  estimate_minor: '12000',
  due_at: null,
  owner_user_id: null,
};

describe('validateServiceOrder', () => {
  it('accepts a valid order and normalizes optional blank fields', () => {
    expect(validateServiceOrder(validInput)).toMatchObject({
      equipment: 'Notebook',
      serial_number: null,
      diagnosis: null,
      estimate_minor: '12000',
    });
  });

  it('rejects invalid statuses, identifiers, and estimates', () => {
    expect(validateServiceOrder({ ...validInput, status: 'pending' })).toBeNull();
    expect(validateServiceOrder({ ...validInput, contact_id: 'not-a-uuid' })).toBeNull();
    expect(validateServiceOrder({ ...validInput, estimate_minor: '-1' })).toBeNull();
  });

  it('validates checklist items and preserves their completion timestamps', () => {
    const completedAt = '2026-03-10T12:30:00.000Z';
    expect(validateServiceOrder({
      ...validInput,
      checklist: [
        { title: 'Registrar fotos', completed: true, completed_at: completedAt },
        { title: 'Testar equipamento', completed: false, completed_at: completedAt },
      ],
    })?.checklist).toEqual([
      { title: 'Registrar fotos', completed: true, completed_at: completedAt },
      { title: 'Testar equipamento', completed: false, completed_at: null },
    ]);
    expect(validateServiceOrder({
      ...validInput,
      checklist: [{ title: 'Registrar fotos', completed: true }],
    })?.checklist?.[0].completed_at).toBeTruthy();
  });

  it('rejects malformed or oversized checklists', () => {
    expect(validateServiceOrder({
      ...validInput,
      checklist: [{ title: 'x'.repeat(161), completed: false }],
    })).toBeNull();
    expect(validateServiceOrder({
      ...validInput,
      checklist: [{ title: 'Registrar fotos', completed: 'yes' }],
    })).toBeNull();
    expect(validateServiceOrder({
      ...validInput,
      checklist: Array.from({ length: 51 }, (_, index) => ({ title: `Item ${index}`, completed: false })),
    })).toBeNull();
  });
});
