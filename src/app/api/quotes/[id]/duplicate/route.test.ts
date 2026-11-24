import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), rpc: vi.fn(), readQuote: vi.fn() }));
vi.mock('@/lib/auth/account', () => ({
  requireRole: mocks.requireRole,
  toErrorResponse: () => Response.json({ error: 'Forbidden' }, { status: 403 }),
}));
vi.mock('@/lib/quotes/server', () => ({ readQuote: mocks.readQuote }));

import { POST } from './route';

const id = '11111111-1111-4111-8111-111111111111';
const duplicateId = '22222222-2222-4222-8222-222222222222';
const request = () => new Request('http://localhost/api/quotes/duplicate', { method: 'POST' });
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireRole.mockResolvedValue({ accountId: 'account-a', supabase: { rpc: mocks.rpc } });
  mocks.rpc.mockResolvedValue({ data: duplicateId, error: null });
  mocks.readQuote.mockResolvedValue({ data: { id: duplicateId, status: 'draft' }, error: null });
});

describe('POST /api/quotes/[id]/duplicate', () => {
  it('requires an agent and scopes the duplication to the session account', async () => {
    const response = await POST(request(), params());
    expect(response.status).toBe(201);
    expect(mocks.requireRole).toHaveBeenCalledWith('agent');
    expect(mocks.rpc).toHaveBeenCalledWith('duplicate_quote', { p_account: 'account-a', p_quote: id });
    expect(await response.json()).toEqual({ quote: { id: duplicateId, status: 'draft' } });
  });

  it('rejects invalid identifiers before calling the database', async () => {
    expect((await POST(request(), params('bad-id'))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns 404 for a quote not accessible to the account', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect((await POST(request(), params())).status).toBe(404);
    expect(mocks.readQuote).not.toHaveBeenCalled();
  });

  it('rejects users without agent permission', async () => {
    mocks.requireRole.mockRejectedValue(new Error('forbidden'));
    expect((await POST(request(), params())).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
