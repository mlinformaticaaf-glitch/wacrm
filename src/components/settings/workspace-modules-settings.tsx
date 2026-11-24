'use client';

import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Bot,
  CalendarDays,
  ChartNoAxesCombined,
  ContactRound,
  FileText,
  ListChecks,
  MessageSquare,
  Package,
  Radio,
  ScrollText,
  Settings2,
  ShieldCheck,
  Tags,
  TrendingUp,
  Truck,
  UsersRound,
  Wallet,
  Workflow,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/hooks/use-auth';
import { useBusinessConfig } from '@/hooks/use-business-config';
import type { ModuleCategory, ModuleEntry, ModuleKey } from '@/lib/business-modules';

const MODULE_ICONS: Record<string, LucideIcon> = {
  BarChart3,
  Bell,
  Boxes,
  Bot,
  CalendarDays,
  ChartNoAxesCombined,
  ContactRound,
  FileText,
  ListChecks,
  MessageSquare,
  Package,
  Radio,
  ScrollText,
  Settings2,
  ShieldCheck,
  Tags,
  TrendingUp,
  Truck,
  UsersRound,
  Wallet,
  Workflow,
  Wrench,
  Zap,
};

const CATEGORIES: ModuleCategory[] = [
  'service',
  'commercial',
  'operations',
  'automation',
  'management',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function WorkspaceModulesSettings() {
  const t = useTranslations('Settings.modules');
  const { canEditSettings, profileLoading } = useAuth();
  const config = useBusinessConfig();
  const { modules, error: configError, reload } = config;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ModuleCategory | 'all'>('all');
  const [pendingAction, setPendingAction] = useState<{ module: ModuleEntry; enabled: boolean } | null>(null);
  const [details, setDetails] = useState<ModuleEntry | null>(null);
  const [configuring, setConfiguring] = useState<ModuleEntry | null>(null);
  const [settingsText, setSettingsText] = useState('{}');
  const [saving, setSaving] = useState(false);

  const filteredModules = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return modules.filter((module) => {
      if (category !== 'all' && module.category !== category) return false;
      if (!search) return true;
      const nameKey = module.is_core ? `core.${module.key}` : `items.${module.key}.name`;
      const descriptionKey = `items.${module.key}.description`;
      const name = t.has(nameKey) ? t(nameKey) : module.name;
      const description = !module.is_core && t.has(descriptionKey) ? t(descriptionKey) : module.description;
      return [
        name,
        description,
        ...module.permissions,
        ...module.entities,
        ...module.inbox_actions,
      ].some((value) => value.toLocaleLowerCase().includes(search));
    });
  }, [category, modules, query, t]);

  async function saveModule(moduleKey: ModuleKey, enabled: boolean, settings?: Record<string, unknown>) {
    setSaving(true);
    try {
      const response = await fetch('/api/business-modules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleKey, enabled, settings }),
      });
      const result = await response.json();
      if (!response.ok) {
        const key = `errors.${result.error}`;
        throw new Error(typeof result.error === 'string' && t.has(key) ? t(key) : t('error'));
      }
      if (!await reload()) throw new Error(t('reloadError'));
      toast.success(settings ? t('settingsSaved') : enabled ? t('moduleEnabled') : t('moduleDisabled'));
      setPendingAction(null);
      setConfiguring(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error'));
    } finally {
      setSaving(false);
    }
  }

  function moduleName(module: ModuleEntry) {
    const key = `items.${module.key}.name`;
    return t.has(key) ? t(key) : module.name;
  }

  function moduleDescription(module: ModuleEntry) {
    const key = `items.${module.key}.description`;
    return t.has(key) ? t(key) : module.description;
  }

  function coreName(key: string, fallback: string) {
    const translationKey = `core.${key}`;
    return t.has(translationKey) ? t(translationKey) : fallback;
  }

  function renderModuleCard(module: ModuleEntry) {
    const Icon = MODULE_ICONS[module.icon] ?? Package;
    const isEnabled = module.status === 'enabled';
    const unavailable = module.status === 'unavailable';
    const missingDependencies = module.missing_dependencies;
    return (
      <Card key={module.key} className="min-w-0">
        <CardContent className="flex h-full flex-col gap-4 pt-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{moduleName(module)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{moduleDescription(module)}</p>
            </div>
            {!module.is_core && (
              <Switch
                checked={isEnabled}
                disabled={!canEditSettings || profileLoading || saving || unavailable || missingDependencies.length > 0}
                aria-label={isEnabled ? t('disableModule', { module: moduleName(module) }) : t('enableModule', { module: moduleName(module) })}
                onCheckedChange={(enabled) => setPendingAction({ module, enabled })}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-muted px-2 py-1 text-muted-foreground">
              {module.is_core ? t('coreStatus') : unavailable ? t('unavailableStatus') : isEnabled ? t('enabledStatus') : t('availableStatus')}
            </span>
            {missingDependencies.length > 0 && (
              <span className="rounded-full bg-amber-500/10 px-2 py-1 text-amber-700 dark:text-amber-300">
                {t('missingDependencies')}
              </span>
            )}
          </div>

          {missingDependencies.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('requires')}: {missingDependencies.join(', ')}
            </p>
          )}

          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
            <button type="button" className="text-sm text-primary hover:underline" onClick={() => setDetails(module)}>
              {t('learnMore')}
            </button>
            {isEnabled && !module.is_core && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canEditSettings || profileLoading || saving}
                onClick={() => {
                  setConfiguring(module);
                  setSettingsText(JSON.stringify(module.workspace_settings, null, 2));
                }}
              >
                {t('configure')}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  function renderModuleGroup(title: string, modules: ModuleEntry[]) {
    if (!modules.length) return null;
    return (
      <section className="space-y-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="grid gap-3 md:grid-cols-2">{modules.map(renderModuleCard)}</div>
      </section>
    );
  }

  const coreModules = filteredModules.filter((module) => module.is_core);
  const activeModules = filteredModules.filter((module) => !module.is_core && module.status === 'enabled');
  const dependencyModules = filteredModules.filter((module) => !module.is_core && module.status === 'available' && module.missing_dependencies.length > 0);
  const availableModules = filteredModules.filter((module) => !module.is_core && module.status === 'available' && module.missing_dependencies.length === 0);
  const unavailableModules = filteredModules.filter((module) => !module.is_core && module.status === 'unavailable');

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('searchPlaceholder')} aria-label={t('search')} />
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value as ModuleCategory | 'all')}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          aria-label={t('category')}
        >
          <option value="all">{t('allCategories')}</option>
          {CATEGORIES.map((item) => <option key={item} value={item}>{t(`categories.${item}`)}</option>)}
        </select>
      </div>

      {configError ? (
        <div role="alert" className="space-y-3 rounded-lg border border-destructive/30 p-4 text-sm">
          <p>{t('loadError')}</p>
          <Button type="button" variant="outline" onClick={() => void reload()}>{t('retry')}</Button>
        </div>
      ) : config.loading ? (
        <p className="text-sm text-muted-foreground">{t('loading')}</p>
      ) : (
        <div className="space-y-7">
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">{t('coreTitle')}</h2>
              <p className="text-sm text-muted-foreground">{t('coreDescription')}</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {coreModules.map((module) => {
                const Icon = MODULE_ICONS[module.icon] ?? Package;
                return (
                  <div key={module.key} className="flex items-center gap-3 rounded-lg border border-border p-3">
                    <Icon className="size-4 shrink-0 text-primary" />
                    <span className="text-sm">{coreName(module.key, module.name)}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{t('required')}</span>
                  </div>
                );
              })}
            </div>
          </section>
          {renderModuleGroup(t('activeTitle'), activeModules)}
          {renderModuleGroup(t('availableTitle'), availableModules)}
          {renderModuleGroup(t('dependenciesTitle'), dependencyModules)}
          {renderModuleGroup(t('unavailableTitle'), unavailableModules)}
          {!filteredModules.length && <p className="text-sm text-muted-foreground">{t('noResults')}</p>}
        </div>
      )}

      <Dialog open={pendingAction !== null} onOpenChange={(open) => { if (!open && !saving) setPendingAction(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pendingAction?.enabled ? t('enableTitle') : t('disableTitle')}</DialogTitle>
            <DialogDescription>
              {pendingAction?.enabled
                ? t('enableDescription', { module: pendingAction ? moduleName(pendingAction.module) : '' })
                : t('disableDescription', { module: pendingAction ? moduleName(pendingAction.module) : '' })}
            </DialogDescription>
          </DialogHeader>
          {pendingAction?.enabled ? (
            <div className="space-y-2 text-sm">
              {pendingAction.module.routes.length > 0 && <p><strong>{t('routes')}:</strong> {pendingAction.module.routes.join(', ')}</p>}
              {pendingAction.module.entities.length > 0 && <p><strong>{t('entities')}:</strong> {pendingAction.module.entities.join(', ')}</p>}
              {pendingAction.module.inbox_actions.length > 0 && <p><strong>{t('inboxActions')}:</strong> {pendingAction.module.inbox_actions.join(', ')}</p>}
            </div>
          ) : <p className="text-sm text-amber-700 dark:text-amber-300">{t('preserveDataWarning')}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setPendingAction(null)}>{t('cancel')}</Button>
            <Button
              type="button"
              variant={pendingAction?.enabled ? 'default' : 'destructive'}
              disabled={saving || !pendingAction}
              onClick={() => pendingAction && void saveModule(pendingAction.module.key as ModuleKey, pendingAction.enabled)}
            >
              {saving ? t('saving') : pendingAction?.enabled ? t('confirmEnable') : t('confirmDisable')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={details !== null} onOpenChange={(open) => { if (!open) setDetails(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{details ? moduleName(details) : ''}</DialogTitle>
            <DialogDescription>{details ? moduleDescription(details) : ''}</DialogDescription>
          </DialogHeader>
          {details && (
            <div className="space-y-2 text-sm">
              <p><strong>{t('version')}:</strong> {details.version}</p>
              {details.dependencies.length > 0 && <p><strong>{t('dependencies')}:</strong> {details.dependencies.join(', ')}</p>}
              {details.permissions.length > 0 && <p><strong>{t('permissions')}:</strong> {details.permissions.join(', ')}</p>}
              {details.entities.length > 0 && <p><strong>{t('entities')}:</strong> {details.entities.join(', ')}</p>}
              {details.inbox_actions.length > 0 && <p><strong>{t('inboxActions')}:</strong> {details.inbox_actions.join(', ')}</p>}
              {details.metrics.length > 0 && <p><strong>{t('metrics')}:</strong> {details.metrics.join(', ')}</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={configuring !== null} onOpenChange={(open) => { if (!open && !saving) setConfiguring(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{configuring ? t('configureTitle', { module: moduleName(configuring) }) : ''}</DialogTitle>
            <DialogDescription>{t('configureDescription')}</DialogDescription>
          </DialogHeader>
          <textarea
            value={settingsText}
            onChange={(event) => setSettingsText(event.target.value)}
            className="min-h-48 w-full rounded-md border border-input bg-background p-3 font-mono text-xs"
            aria-label={t('settingsJson')}
            spellCheck={false}
          />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setConfiguring(null)}>{t('cancel')}</Button>
            <Button
              type="button"
              disabled={saving || !configuring}
              onClick={() => {
                if (!configuring) return;
                try {
                  const parsed: unknown = JSON.parse(settingsText);
                  if (!isRecord(parsed)) throw new Error(t('invalidSettings'));
                  void saveModule(configuring.key as ModuleKey, true, parsed);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : t('invalidSettings'));
                }
              }}
            >
              {saving ? t('saving') : t('saveSettings')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
