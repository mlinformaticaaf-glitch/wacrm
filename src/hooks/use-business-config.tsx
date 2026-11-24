'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import {
  CORE_MODULE_KEYS,
  LEGACY_MODULES,
  moduleKeyFromLegacy,
  moduleKeysFromLegacy,
  validateModuleKeys,
  type LegacyModule,
  type ModuleEntry,
  type ModuleKey,
} from '@/lib/business-modules';
import { isBusinessSegment, type BusinessSegment } from '@/lib/business-settings';

type State = { enabled: ModuleKey[]; modules: ModuleEntry[]; segment: BusinessSegment | null; loading: boolean; error: boolean; reload: () => Promise<boolean> };
const Context = createContext<State | null>(null);
export function BusinessConfigProvider({ children }: { children: ReactNode }) {
  const { accountId } = useAuth();
  const [enabled, setEnabled] = useState<ModuleKey[]>(moduleKeysFromLegacy(LEGACY_MODULES));
  const [modules, setModules] = useState<ModuleEntry[]>([]);
  const [segment, setSegment] = useState<BusinessSegment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const reload = useCallback(async () => {
    if (!accountId) return false;
    try {
      const [response, settingsResponse] = await Promise.all([
        fetch('/api/business-modules', { cache: 'no-store' }),
        fetch('/api/business-settings', { cache: 'no-store' }).catch(() => null),
      ]);
      if (!response.ok) throw new Error();
      const payload = await response.json();
      const moduleKeys = validateModuleKeys(payload.moduleKeys) ?? moduleKeysFromLegacy(payload.enabled);
      if (!Array.isArray(payload.modules)) throw new Error('Invalid module definitions');
      const settings = settingsResponse?.ok ? (await settingsResponse.json()).settings : null;
      setEnabled(moduleKeys);
      setModules(payload.modules as ModuleEntry[]);
      setSegment(isBusinessSegment(settings?.segment) ? settings.segment : null);
      setError(false);
      return true;
    } catch { setError(true); return false; } finally { setLoading(false); }
  }, [accountId]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!accountId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`workspace-modules:${accountId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workspace_modules', filter: `account_id=eq.${accountId}` },
        () => { void reload(); },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [accountId, reload]);
  return <Context.Provider value={{ enabled, modules, segment, loading, error, reload }}>{children}</Context.Provider>;
}
export function useBusinessConfig() {
  const context = useContext(Context);
  if (!context) throw new Error('BusinessConfigProvider is missing');
  return context;
}
export function useEnabledModule(module: ModuleKey | LegacyModule) {
  const { enabled, loading } = useBusinessConfig();
  if ((CORE_MODULE_KEYS as readonly string[]).includes(module)) return true;
  const moduleKey = (LEGACY_MODULES as readonly string[]).includes(module)
    ? moduleKeyFromLegacy(module as LegacyModule)
    : module as ModuleKey;
  return !loading && !!moduleKey && enabled.includes(moduleKey);
}
