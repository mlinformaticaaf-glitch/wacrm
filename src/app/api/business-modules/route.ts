import { NextResponse } from 'next/server';

import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  legacyModulesFromKeys,
  type ModuleDefinition,
  type ModuleEntry,
  type ModuleKey,
  type WorkspaceModule,
} from '@/lib/business-modules';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const [definitionsResult, workspaceResult] = await Promise.all([
      ctx.supabase.from('module_definitions').select('*').order('is_core', { ascending: false }).order('name'),
      ctx.supabase
        .from('workspace_modules')
        .select('*')
        .eq('account_id', ctx.accountId),
    ]);

    if (definitionsResult.error) {
      console.error('[business-modules] definitions query failed:', definitionsResult.error);
      return NextResponse.json({ error: 'Could not load module definitions' }, { status: 500 });
    }
    if (workspaceResult.error) {
      console.error('[business-modules] workspace modules query failed:', workspaceResult.error);
      return NextResponse.json({ error: 'Could not load workspace modules' }, { status: 500 });
    }

    const definitions = (definitionsResult.data ?? []) as ModuleDefinition[];
    const workspaceModules = (workspaceResult.data ?? []) as WorkspaceModule[];
    const records = new Map(workspaceModules.map((record) => [record.module_key, record]));
    const activeKeys = new Set(
      workspaceModules.filter((record) => record.status === 'enabled').map((record) => record.module_key),
    );
    const activeDependencyKeys = new Set([
      ...activeKeys,
      ...definitions.filter((definition) => definition.is_core).map((definition) => definition.key),
    ]);
    const modules: ModuleEntry[] = definitions.map((definition) => {
      const workspaceModule = records.get(definition.key as ModuleKey);
      const missingDependencies = definition.dependencies.filter(
        (dependency) => !activeDependencyKeys.has(dependency as ModuleKey),
      );
      let status: ModuleEntry['status'];
      if (definition.is_core) status = 'enabled';
      else if (!definition.is_available) status = 'unavailable';
      else if (workspaceModule?.status === 'enabled') status = 'enabled';
      else status = 'available';
      return {
        ...definition,
        status,
        missing_dependencies: missingDependencies,
        workspace_settings: workspaceModule?.settings ?? definition.default_settings,
      };
    });

    return NextResponse.json({
      modules,
      moduleKeys: [...activeKeys],
      enabled: legacyModulesFromKeys([...activeKeys]),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:modules:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    if (!isRecord(body)) {
      return NextResponse.json({ error: 'Invalid module update' }, { status: 400 });
    }

    const moduleKey = body.moduleKey;
    const enabled = body.enabled;
    const settings = body.settings;
    if (
      typeof moduleKey !== 'string' ||
      !/^[a-z][a-z0-9_]{1,63}$/.test(moduleKey) ||
      typeof enabled !== 'boolean' ||
      (settings !== undefined && (!isRecord(settings) || JSON.stringify(settings).length > 20_000))
    ) {
      return NextResponse.json({ error: 'Invalid module update' }, { status: 400 });
    }

    const { error } = await ctx.supabase.rpc('set_workspace_module', {
      p_account_id: ctx.accountId,
      p_module_key: moduleKey,
      p_enabled: enabled,
      p_settings: settings ?? null,
    });
    if (error) {
      console.error('[business-modules] update failed:', error);
      if (error.code === '42501') {
        return NextResponse.json({ error: 'You do not have permission to manage modules' }, { status: 403 });
      }
      if (error.code === 'P0002') {
        return NextResponse.json({ error: 'Module not found' }, { status: 404 });
      }
      if (error.code === '23514') {
        const errorKey = error.message.split(':')[0];
        if ([
          'module_dependencies_missing',
          'module_has_active_dependents',
          'module_unavailable',
          'core_module_cannot_be_changed',
        ].includes(errorKey)) {
          return NextResponse.json({ error: errorKey }, { status: 409 });
        }
        return NextResponse.json({ error: 'module_update_conflict' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Could not save module settings' }, { status: 500 });
    }

    const { data: module, error: fetchError } = await ctx.supabase
      .from('workspace_modules')
      .select('*')
      .eq('account_id', ctx.accountId)
      .eq('module_key', moduleKey)
      .single();
    if (fetchError) {
      console.error('[business-modules] saved module read failed:', fetchError);
      return NextResponse.json({ error: 'Module was saved but could not be reloaded' }, { status: 500 });
    }

    return NextResponse.json({ module: module as WorkspaceModule, moduleKey: moduleKey as ModuleKey });
  } catch (error) {
    return toErrorResponse(error);
  }
}
