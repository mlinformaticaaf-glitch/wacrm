import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchInitialSession } from './auth-session';

afterEach(() => vi.useRealTimers());

describe('initial session lookup', () => {
  it('reports timeout without treating it as sign-out and accepts a late session', async () => {
    vi.useFakeTimers();
    let finish!: (value: { data: { session: { user: string } | null }; error: unknown }) => void;
    const pending = new Promise<{ data: { session: { user: string } | null }; error: unknown }>((resolve) => { finish = resolve; });
    const handlers = { timeout: vi.fn(), resolved: vi.fn(), failed: vi.fn() };
    watchInitialSession(pending, handlers);
    await vi.advanceTimersByTimeAsync(3000);
    expect(handlers.timeout).toHaveBeenCalledOnce();
    expect(handlers.resolved).not.toHaveBeenCalled();
    finish({ data: { session: { user: 'valid' } }, error: null });
    await vi.waitFor(() => expect(handlers.resolved).toHaveBeenCalledWith({ user: 'valid' }));
  });

  it('distinguishes a confirmed missing session from an error', async () => {
    const handlers = { timeout: vi.fn(), resolved: vi.fn(), failed: vi.fn() };
    watchInitialSession(Promise.resolve({ data: { session: null }, error: null }), handlers);
    await vi.waitFor(() => expect(handlers.resolved).toHaveBeenCalledWith(null));
    watchInitialSession(Promise.resolve({ data: { session: null }, error: new Error('offline') }), handlers);
    await vi.waitFor(() => expect(handlers.failed).toHaveBeenCalledOnce());
    expect(handlers.resolved).toHaveBeenCalledOnce();
  });

  it('ignores stale results after an auth event or unmount', async () => {
    vi.useFakeTimers();
    let finish!: (value: { data: { session: string | null }; error: unknown }) => void;
    const pending = new Promise<{ data: { session: string | null }; error: unknown }>((resolve) => { finish = resolve; });
    const handlers = { timeout: vi.fn(), resolved: vi.fn(), failed: vi.fn() };
    const cancel = watchInitialSession(pending, handlers);
    cancel();
    finish({ data: { session: 'stale' }, error: null });
    await vi.advanceTimersByTimeAsync(4000);
    expect(handlers.timeout).not.toHaveBeenCalled();
    expect(handlers.resolved).not.toHaveBeenCalled();
  });
});
