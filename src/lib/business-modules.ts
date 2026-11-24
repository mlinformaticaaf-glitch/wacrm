import type { BusinessSegment } from './business-settings';

export const CORE_MODULE_KEYS = [
  'authentication',
  'team',
  'contacts',
  'inbox',
  'tags',
  'custom_fields',
  'notifications',
  'settings',
  'audit',
  'basic_automations',
] as const;

export const MODULE_KEYS = [
  'sales',
  'catalog',
  'agenda',
  'service_orders',
  'documents_protocols',
  'finance',
  'deliveries_pickups',
  'broadcasts',
  'advanced_automations',
  'flows',
  'ai_agents',
  'advanced_reports',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number] | (string & {});
export type CoreModuleKey = (typeof CORE_MODULE_KEYS)[number];
export type ModuleCategory =
  | 'service'
  | 'commercial'
  | 'operations'
  | 'automation'
  | 'management';
export type ModuleStatus = 'available' | 'enabled' | 'disabled' | 'unavailable';

export interface ModuleDefinition {
  id: string;
  key: ModuleKey | CoreModuleKey;
  name: string;
  description: string;
  icon: string;
  category: ModuleCategory;
  version: string;
  dependencies: string[];
  is_core: boolean;
  is_available: boolean;
  permissions: string[];
  routes: string[];
  entities: string[];
  inbox_actions: string[];
  metrics: string[];
  default_settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceModule {
  id: string;
  account_id: string;
  module_key: ModuleKey;
  status: 'enabled' | 'disabled';
  enabled_at: string | null;
  enabled_by_user_id: string | null;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ModuleEntry extends ModuleDefinition {
  status: ModuleStatus;
  missing_dependencies: string[];
  workspace_settings: Record<string, unknown>;
}

export const CORE_MODULES = [
  { key: 'authentication', name: 'Autenticação e workspace', icon: 'ShieldCheck' },
  { key: 'team', name: 'Usuários, equipe, setores e permissões', icon: 'UsersRound' },
  { key: 'contacts', name: 'Contatos', icon: 'ContactRound' },
  { key: 'inbox', name: 'Inbox e WhatsApp', icon: 'MessageSquare' },
  { key: 'tags', name: 'Tags', icon: 'Tags' },
  { key: 'custom_fields', name: 'Campos personalizados', icon: 'ListChecks' },
  { key: 'notifications', name: 'Notificações', icon: 'Bell' },
  { key: 'settings', name: 'Configurações gerais', icon: 'Settings2' },
  { key: 'audit', name: 'Histórico e auditoria', icon: 'ScrollText' },
  { key: 'basic_automations', name: 'Automações básicas', icon: 'Zap' },
] as const;

export const LEGACY_MODULES = [
  'inbox',
  'contacts',
  'agenda',
  'pipelines',
  'broadcasts',
  'automations',
  'catalog',
] as const;
export type LegacyModule = (typeof LEGACY_MODULES)[number];
export const BUSINESS_MODULES = LEGACY_MODULES;
export type BusinessModule = LegacyModule;

const LEGACY_TO_MODULE: Partial<Record<LegacyModule, ModuleKey>> = {
  agenda: 'agenda',
  pipelines: 'sales',
  broadcasts: 'broadcasts',
  automations: 'advanced_automations',
  catalog: 'catalog',
};

const PATH_MODULES: Record<string, ModuleKey> = {
  '/pipelines': 'sales',
  '/deals': 'sales',
  '/catalog': 'catalog',
  '/quotes': 'catalog',
  '/agenda': 'agenda',
  '/service-orders': 'service_orders',
  '/protocols': 'documents_protocols',
  '/finance': 'finance',
  '/deliveries': 'deliveries_pickups',
  '/broadcasts': 'broadcasts',
  '/automations': 'advanced_automations',
  '/flows': 'flows',
  '/agents': 'ai_agents',
  '/reports': 'advanced_reports',
};

const SEGMENT_MODULES: Record<BusinessSegment, LegacyModule[]> = {
  retail: ['inbox', 'contacts', 'catalog', 'pipelines', 'broadcasts', 'automations'],
  clinic: ['inbox', 'contacts', 'catalog', 'agenda', 'automations'],
  services: ['inbox', 'contacts', 'catalog', 'agenda', 'pipelines', 'automations'],
  repair: ['inbox', 'contacts', 'catalog', 'agenda', 'pipelines', 'automations'],
  beauty: ['inbox', 'contacts', 'catalog', 'agenda', 'broadcasts', 'automations'],
  mixed: [...LEGACY_MODULES],
  custom: [...LEGACY_MODULES.filter((module) => module !== 'catalog')],
};

export function suggestedModules(segment: BusinessSegment): LegacyModule[] {
  return [...SEGMENT_MODULES[segment]];
}

export function validateBusinessModules(value: unknown): LegacyModule[] | null {
  if (
    !Array.isArray(value) ||
    value.some(
      (item) =>
        typeof item !== 'string' ||
        !(LEGACY_MODULES as readonly string[]).includes(item),
    )
  ) {
    return null;
  }
  if (new Set(value).size !== value.length) return null;
  if ((value.includes('inbox') || value.includes('agenda')) && !value.includes('contacts')) {
    return null;
  }
  return value as LegacyModule[];
}

export function validateModuleKeys(value: unknown): ModuleKey[] | null {
  if (
    !Array.isArray(value) ||
    value.some(
      (item) =>
        typeof item !== 'string' ||
        !/^[a-z][a-z0-9_]{1,63}$/.test(item),
    )
  ) {
    return null;
  }
  if (new Set(value).size !== value.length) return null;
  return value as ModuleKey[];
}

export function moduleKeysFromLegacy(value: unknown): ModuleKey[] {
  const legacy = validateBusinessModules(value) ?? [...LEGACY_MODULES];
  const keys = new Set<ModuleKey>(['flows', 'ai_agents']);
  for (const legacyModule of legacy) {
    const key = LEGACY_TO_MODULE[legacyModule];
    if (key) keys.add(key);
  }
  return [...keys];
}

export function moduleKeyFromLegacy(module: LegacyModule): ModuleKey | undefined {
  return LEGACY_TO_MODULE[module];
}

export function legacyModulesFromKeys(keys: readonly string[]): LegacyModule[] {
  const enabled = new Set<LegacyModule>(['inbox', 'contacts']);
  if (keys.includes('agenda')) enabled.add('agenda');
  if (keys.includes('sales')) enabled.add('pipelines');
  if (keys.includes('broadcasts')) enabled.add('broadcasts');
  if (keys.includes('advanced_automations')) enabled.add('automations');
  if (keys.includes('catalog')) enabled.add('catalog');
  return [...enabled];
}

export function moduleForPath(path: string): ModuleKey | undefined {
  const normalized = `/${path.split('/').filter(Boolean)[0] ?? ''}`;
  return PATH_MODULES[normalized];
}

