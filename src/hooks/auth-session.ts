/** Observe session initialization without interpreting a timeout as sign-out. */
export function watchInitialSession<T>(
  request: Promise<{ data: { session: T | null }; error: unknown }>,
  handlers: { timeout: () => void; resolved: (session: T | null) => void; failed: () => void },
  timeoutMs = 3000,
): () => void {
  let active = true;
  const timer = setTimeout(() => { if (active) handlers.timeout(); }, timeoutMs);
  void request.then(({ data, error }) => {
    if (!active) return;
    clearTimeout(timer);
    if (error) handlers.failed();
    else handlers.resolved(data.session);
  }).catch(() => {
    if (!active) return;
    clearTimeout(timer);
    handlers.failed();
  });
  return () => { active = false; clearTimeout(timer); };
}
