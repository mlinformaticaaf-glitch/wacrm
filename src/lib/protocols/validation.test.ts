import { describe, expect, it } from 'vitest';
import { validateProtocol } from './validation';

const validInput = {
  contact_id: '13b0bc58-51da-4a14-9dc8-512e298f5ed1',
  conversation_id: null,
  protocol_number: 'P-2026-001',
  act_type: 'Registro',
  interested_party: '',
  required_documents: ['Documento de identidade'],
  notes: '',
  status: 'received',
  due_at: null,
  fee_minor: '12000',
};

describe('validateProtocol', () => {
  it('accepts a valid protocol and normalizes optional fields', () => {
    expect(validateProtocol(validInput)).toMatchObject({
      protocol_number: 'P-2026-001',
      interested_party: null,
      required_documents: ['Documento de identidade'],
      fee_minor: '12000',
    });
  });

  it('rejects invalid status, contact, document list, and fee', () => {
    expect(validateProtocol({ ...validInput, status: 'pending' })).toBeNull();
    expect(validateProtocol({ ...validInput, contact_id: 'bad' })).toBeNull();
    expect(validateProtocol({ ...validInput, required_documents: [''] })).toBeNull();
    expect(validateProtocol({ ...validInput, fee_minor: '-1' })).toBeNull();
  });
});
