CREATE TABLE module_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'Package',
  category TEXT NOT NULL CHECK (category IN ('service', 'commercial', 'operations', 'automation', 'management')),
  version TEXT NOT NULL DEFAULT '1.0.0',
  dependencies TEXT[] NOT NULL DEFAULT '{}',
  is_core BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  routes TEXT[] NOT NULL DEFAULT '{}',
  entities TEXT[] NOT NULL DEFAULT '{}',
  inbox_actions TEXT[] NOT NULL DEFAULT '{}',
  metrics TEXT[] NOT NULL DEFAULT '{}',
  default_settings JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON module_definitions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

INSERT INTO module_definitions (
  module_key, name, description, icon, category, is_core, permissions, routes, entities, inbox_actions, metrics, default_settings
) VALUES
  ('authentication', 'Authentication and workspace', 'Workspace identity, sign-in, and account isolation.', 'ShieldCheck', 'management', TRUE, '{}', '{}', '{accounts,profiles}', '{}', '{}', '{}'),
  ('team', 'Users, teams, sectors, and permissions', 'Workspace members, teams, sectors, and access control.', 'UsersRound', 'management', TRUE, '{}', '{}', '{profiles,sectors}', '{}', '{}', '{}'),
  ('contacts', 'Contacts', 'Contact records, tags, and custom fields.', 'ContactRound', 'service', TRUE, '{}', '{/contacts}', '{contacts,tags,custom_fields}', '{}', '{}', '{}'),
  ('inbox', 'Inbox and WhatsApp', 'Customer conversations and messaging.', 'MessageSquare', 'service', TRUE, '{}', '{/inbox}', '{conversations,messages}', '{}', '{}', '{}'),
  ('tags', 'Tags', 'Shared contact and conversation tags.', 'Tags', 'service', TRUE, '{}', '{}', '{tags}', '{}', '{}', '{}'),
  ('custom_fields', 'Custom fields', 'Workspace custom fields for existing records.', 'ListChecks', 'management', TRUE, '{}', '{}', '{custom_fields}', '{}', '{}', '{}'),
  ('notifications', 'Notifications', 'Workspace notifications and unread indicators.', 'Bell', 'service', TRUE, '{}', '{/notifications}', '{notifications}', '{}', '{}', '{}'),
  ('settings', 'General settings', 'Workspace profile, users, and shared configuration.', 'Settings2', 'management', TRUE, '{modules.manage}', '{/settings}', '{}', '{}', '{}', '{}'),
  ('audit', 'History and audit', 'Operational and administrative change history.', 'ScrollText', 'management', TRUE, '{}', '{}', '{audit_logs}', '{}', '{}', '{}'),
  ('basic_automations', 'Basic automations', 'Core automation support required by existing workflows.', 'Zap', 'automation', TRUE, '{}', '{}', '{automations}', '{}', '{}', '{}'),
  ('sales', 'Sales', 'Sales pipelines, deals, and revenue tracking.', 'TrendingUp', 'commercial', FALSE, '{sales.view,sales.create,sales.edit}', '{/pipelines}', '{pipelines,deals}', '{create_deal}', '{deals_by_stage,conversion_rate}', '{"currency":"BRL"}'),
  ('catalog', 'Catalog', 'Products and services used by quotes and sales.', 'Boxes', 'commercial', FALSE, '{catalog.view,catalog.create,catalog.edit}', '{/catalog}', '{catalog_items,quotes}', '{create_quote}', '{catalog_usage,quote_value}', '{}'),
  ('agenda', 'Agenda', 'Appointments, availability, and reminders.', 'CalendarDays', 'operations', FALSE, '{agenda.view,agenda.create,agenda.edit}', '{/agenda}', '{appointments,business_resources}', '{create_appointment}', '{appointments_by_status}', '{"default_duration_minutes":30}'),
  ('service_orders', 'Service orders', 'Work orders, repairs, and technical service records.', 'Wrench', 'operations', FALSE, '{service_orders.view,service_orders.create,service_orders.edit}', '{}', '{service_orders}', '{create_service_order}', '{service_orders_by_status}', '{}'),
  ('documents_protocols', 'Documents and protocols', 'Document intake, protocol tracking, and deadlines.', 'FileText', 'operations', FALSE, '{protocols.view,protocols.create,protocols.edit}', '{}', '{documents,protocols}', '{create_protocol}', '{protocols_by_status}', '{}'),
  ('finance', 'Finance', 'Payments, billing, and financial summaries.', 'Wallet', 'management', FALSE, '{financial.view,financial.edit}', '{}', '{payments,charges}', '{}', '{revenue,receivables}', '{}'),
  ('deliveries_pickups', 'Deliveries and pickups', 'Delivery, pickup, address, and fulfillment status.', 'Truck', 'operations', FALSE, '{deliveries.view,deliveries.edit}', '{}', '{deliveries}', '{create_delivery}', '{deliveries_by_status}', '{}'),
  ('broadcasts', 'Broadcasts', 'WhatsApp broadcasts and campaign management.', 'Radio', 'commercial', FALSE, '{broadcasts.view,broadcasts.create,broadcasts.edit}', '{/broadcasts}', '{broadcasts,broadcast_recipients}', '{}', '{broadcast_delivery}', '{}'),
  ('advanced_automations', 'Advanced automations', 'Configurable automation rules and triggers.', 'Zap', 'automation', FALSE, '{automations.view,automations.create,automations.edit}', '{/automations}', '{automations,automation_steps}', '{}', '{automation_runs}', '{}'),
  ('flows', 'Flows', 'Visual workflow design and execution.', 'Workflow', 'automation', FALSE, '{flows.view,flows.create,flows.edit}', '{/flows}', '{flows,flow_runs}', '{}', '{flow_runs}', '{}'),
  ('ai_agents', 'AI agents', 'AI agent configuration, knowledge, and review controls.', 'Bot', 'automation', FALSE, '{ai_agents.view,ai_agents.manage}', '{/agents}', '{ai_agents,ai_knowledge_chunks}', '{}', '{ai_usage}', '{}'),
  ('advanced_reports', 'Advanced reports', 'Extended operational and commercial reporting.', 'ChartNoAxesCombined', 'management', FALSE, '{reports.view}', '{}', '{report_snapshots}', '{}', '{sla,productivity,backlog}', '{}');

UPDATE module_definitions SET dependencies = '{contacts}' WHERE module_key = 'agenda';
UPDATE module_definitions SET dependencies = '{catalog}' WHERE module_key = 'service_orders';
UPDATE module_definitions SET dependencies = '{advanced_automations}' WHERE module_key = 'flows';
UPDATE module_definitions
SET is_available = FALSE
WHERE module_key IN ('service_orders', 'documents_protocols', 'finance', 'deliveries_pickups', 'advanced_reports');

CREATE TABLE module_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_key TEXT NOT NULL REFERENCES module_definitions(module_key) ON DELETE CASCADE,
  permission_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO module_permissions (module_key, permission_key, name, description)
SELECT d.module_key, permission_key, permission_key, d.description
FROM module_definitions d
CROSS JOIN LATERAL unnest(d.permissions) AS permissions(permission_key);

CREATE TABLE workspace_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL REFERENCES module_definitions(module_key) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('enabled', 'disabled')),
  enabled_at TIMESTAMPTZ,
  enabled_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  settings JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, module_key),
  CHECK ((status = 'enabled') = (enabled_at IS NOT NULL))
);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON workspace_modules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX workspace_modules_enabled ON workspace_modules(account_id, status);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND tablename = 'workspace_modules'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE workspace_modules;
  END IF;
END $$;

CREATE TABLE module_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL REFERENCES module_definitions(module_key) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('enabled', 'disabled', 'settings_changed')),
  performed_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  previous_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX module_audit_logs_account_created ON module_audit_logs(account_id, created_at DESC);

ALTER TABLE module_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE module_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE module_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY module_definitions_read ON module_definitions FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY module_permissions_read ON module_permissions FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY workspace_modules_read ON workspace_modules FOR SELECT TO authenticated
  USING (is_account_member(account_id));
CREATE POLICY module_audit_logs_read ON module_audit_logs FOR SELECT TO authenticated
  USING (is_account_member(account_id, 'admin'));

INSERT INTO workspace_modules (account_id, module_key, status, enabled_at, settings)
SELECT
  a.id,
  d.module_key,
  CASE
    WHEN d.is_available AND CASE d.module_key
      WHEN 'sales' THEN COALESCE('pipelines' = ANY(am.enabled), TRUE)
      WHEN 'catalog' THEN COALESCE('catalog' = ANY(am.enabled), FALSE)
      WHEN 'agenda' THEN COALESCE('agenda' = ANY(am.enabled), TRUE)
      WHEN 'broadcasts' THEN COALESCE('broadcasts' = ANY(am.enabled), TRUE)
      WHEN 'advanced_automations' THEN COALESCE('automations' = ANY(am.enabled), TRUE)
      WHEN 'flows' THEN COALESCE('automations' = ANY(am.enabled), TRUE)
      WHEN 'ai_agents' THEN TRUE
      ELSE FALSE
    END THEN 'enabled'
    ELSE 'disabled'
  END,
  CASE
    WHEN d.is_available AND CASE d.module_key
      WHEN 'sales' THEN COALESCE('pipelines' = ANY(am.enabled), TRUE)
      WHEN 'catalog' THEN COALESCE('catalog' = ANY(am.enabled), FALSE)
      WHEN 'agenda' THEN COALESCE('agenda' = ANY(am.enabled), TRUE)
      WHEN 'broadcasts' THEN COALESCE('broadcasts' = ANY(am.enabled), TRUE)
      WHEN 'advanced_automations' THEN COALESCE('automations' = ANY(am.enabled), TRUE)
      WHEN 'flows' THEN COALESCE('automations' = ANY(am.enabled), TRUE)
      WHEN 'ai_agents' THEN TRUE
      ELSE FALSE
    END THEN NOW()
    ELSE NULL
  END,
  d.default_settings
FROM accounts a
CROSS JOIN module_definitions d
LEFT JOIN account_modules am ON am.account_id = a.id
WHERE NOT d.is_core;

CREATE OR REPLACE FUNCTION initialize_workspace_modules_for_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO workspace_modules (account_id, module_key, status, enabled_at, settings)
  SELECT
    NEW.id,
    d.module_key,
    CASE
      WHEN d.is_available AND CASE d.module_key
        WHEN 'sales' THEN TRUE
        WHEN 'catalog' THEN FALSE
        WHEN 'agenda' THEN TRUE
        WHEN 'broadcasts' THEN TRUE
        WHEN 'advanced_automations' THEN TRUE
        WHEN 'flows' THEN TRUE
        WHEN 'ai_agents' THEN TRUE
        ELSE FALSE
      END THEN 'enabled'
      ELSE 'disabled'
    END,
    CASE
      WHEN d.is_available AND CASE d.module_key
        WHEN 'sales' THEN TRUE
        WHEN 'catalog' THEN FALSE
        WHEN 'agenda' THEN TRUE
        WHEN 'broadcasts' THEN TRUE
        WHEN 'advanced_automations' THEN TRUE
        WHEN 'flows' THEN TRUE
        WHEN 'ai_agents' THEN TRUE
        ELSE FALSE
      END THEN NOW()
      ELSE NULL
    END,
    d.default_settings
  FROM module_definitions d
  WHERE NOT d.is_core;
  RETURN NEW;
END;
$$;

CREATE TRIGGER initialize_workspace_modules_after_account_insert
AFTER INSERT ON accounts
FOR EACH ROW EXECUTE FUNCTION initialize_workspace_modules_for_account();

CREATE OR REPLACE FUNCTION is_workspace_module_enabled(p_account_id UUID, p_module_key TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM workspace_modules
    WHERE account_id = p_account_id
      AND module_key = p_module_key
      AND status = 'enabled'
  );
$$;
REVOKE ALL ON FUNCTION is_workspace_module_enabled(UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION guard_workspace_module_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  row_value JSONB;
  account_value UUID;
  module_key TEXT := TG_ARGV[0];
  parent_id UUID;
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  row_value := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  account_value := NULLIF(row_value->>'account_id', '')::UUID;

  IF account_value IS NULL THEN
    CASE TG_TABLE_NAME
      WHEN 'pipeline_stages' THEN
        parent_id := NULLIF(row_value->>'pipeline_id', '')::UUID;
        SELECT account_id INTO account_value FROM pipelines WHERE id = parent_id;
      WHEN 'broadcast_recipients' THEN
        parent_id := NULLIF(row_value->>'broadcast_id', '')::UUID;
        SELECT account_id INTO account_value FROM broadcasts WHERE id = parent_id;
      WHEN 'automation_steps' THEN
        parent_id := NULLIF(row_value->>'automation_id', '')::UUID;
        SELECT account_id INTO account_value FROM automations WHERE id = parent_id;
      WHEN 'automation_pending_executions' THEN
        parent_id := NULLIF(row_value->>'automation_id', '')::UUID;
        SELECT account_id INTO account_value FROM automations WHERE id = parent_id;
      WHEN 'flow_nodes' THEN
        parent_id := NULLIF(row_value->>'flow_id', '')::UUID;
        SELECT account_id INTO account_value FROM flows WHERE id = parent_id;
      WHEN 'flow_runs' THEN
        parent_id := NULLIF(row_value->>'flow_id', '')::UUID;
        SELECT account_id INTO account_value FROM flows WHERE id = parent_id;
      WHEN 'flow_run_events' THEN
        parent_id := NULLIF(row_value->>'flow_run_id', '')::UUID;
        SELECT f.account_id INTO account_value
        FROM flow_runs r
        JOIN flows f ON f.id = r.flow_id
        WHERE r.id = parent_id;
      WHEN 'resource_availability_settings' THEN
        parent_id := NULLIF(row_value->>'resource_id', '')::UUID;
        SELECT account_id INTO account_value FROM business_resources WHERE id = parent_id;
      WHEN 'resource_availability_windows' THEN
        parent_id := NULLIF(row_value->>'resource_id', '')::UUID;
        SELECT account_id INTO account_value FROM business_resources WHERE id = parent_id;
    END CASE;
  END IF;

  IF account_value IS NULL OR NOT is_workspace_module_enabled(account_value, module_key) THEN
    RAISE EXCEPTION 'workspace_module_disabled:%', module_key USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION guard_workspace_module_write() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sales_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON deals
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('sales');
CREATE TRIGGER pipelines_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON pipelines
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('sales');
CREATE TRIGGER pipeline_stages_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('sales');
CREATE TRIGGER catalog_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON catalog_items
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('catalog');
CREATE TRIGGER quotes_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON quotes
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('catalog');
CREATE TRIGGER quote_items_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON quote_items
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('catalog');
CREATE TRIGGER agenda_appointments_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER agenda_scheduled_messages_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON scheduled_messages
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER agenda_resources_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON business_resources
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER agenda_availability_settings_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON resource_availability_settings
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER agenda_availability_windows_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON resource_availability_windows
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER agenda_resource_blocks_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON resource_blocks
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('agenda');
CREATE TRIGGER broadcasts_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON broadcasts
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('broadcasts');
CREATE TRIGGER broadcast_recipients_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON broadcast_recipients
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('broadcasts');
CREATE TRIGGER automations_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON automations
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('advanced_automations');
CREATE TRIGGER automation_steps_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON automation_steps
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('advanced_automations');
CREATE TRIGGER automation_logs_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON automation_logs
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('advanced_automations');
CREATE TRIGGER automation_pending_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON automation_pending_executions
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('advanced_automations');
CREATE TRIGGER flows_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON flows
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('flows');
CREATE TRIGGER flow_nodes_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON flow_nodes
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('flows');
CREATE TRIGGER flow_runs_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON flow_runs
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('flows');
CREATE TRIGGER flow_run_events_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON flow_run_events
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('flows');
CREATE TRIGGER ai_configs_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ai_configs
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('ai_agents');
CREATE TRIGGER ai_documents_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ai_knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('ai_agents');
CREATE TRIGGER ai_chunks_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ai_knowledge_chunks
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('ai_agents');
CREATE TRIGGER ai_usage_module_write_guard BEFORE INSERT OR UPDATE OR DELETE ON ai_usage_log
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('ai_agents');

CREATE OR REPLACE FUNCTION set_workspace_module(
  p_account_id UUID,
  p_module_key TEXT,
  p_enabled BOOLEAN,
  p_settings JSONB DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  definition module_definitions%ROWTYPE;
  current_module workspace_modules%ROWTYPE;
  previous_json JSONB;
  next_json JSONB;
  audit_action TEXT;
  dependent_name TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT is_account_member(p_account_id, 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO definition
  FROM module_definitions
  WHERE module_key = p_module_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'module_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF definition.is_core THEN
    RAISE EXCEPTION 'core_module_cannot_be_changed' USING ERRCODE = '23514';
  END IF;
  IF p_enabled IS TRUE AND NOT definition.is_available THEN
    RAISE EXCEPTION 'module_unavailable' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO current_module
  FROM workspace_modules
  WHERE account_id = p_account_id AND module_key = p_module_key
  FOR UPDATE;

  IF p_enabled IS TRUE THEN
    IF EXISTS (
      SELECT 1
      FROM unnest(definition.dependencies) AS dependencies(dependency_key)
      WHERE NOT EXISTS (
        SELECT 1
        FROM module_definitions dependency
        WHERE dependency.module_key = dependency_key
          AND (
            dependency.is_core
            OR EXISTS (
              SELECT 1 FROM workspace_modules wm
              WHERE wm.account_id = p_account_id
                AND wm.module_key = dependency_key
                AND wm.status = 'enabled'
            )
          )
      )
    ) THEN
      RAISE EXCEPTION 'module_dependencies_missing' USING ERRCODE = '23514';
    END IF;
    audit_action := CASE
      WHEN current_module.status = 'enabled' AND p_settings IS NOT NULL THEN 'settings_changed'
      ELSE 'enabled'
    END;
    INSERT INTO workspace_modules (
      account_id, module_key, status, enabled_at, enabled_by_user_id, settings
    ) VALUES (
      p_account_id, p_module_key, 'enabled', NOW(), auth.uid(),
      COALESCE(p_settings, current_module.settings, definition.default_settings)
    )
    ON CONFLICT (account_id, module_key) DO UPDATE SET
      status = 'enabled',
      enabled_at = COALESCE(workspace_modules.enabled_at, NOW()),
      enabled_by_user_id = COALESCE(workspace_modules.enabled_by_user_id, auth.uid()),
      settings = COALESCE(p_settings, workspace_modules.settings);
  ELSE
    SELECT d.name INTO dependent_name
    FROM module_definitions d
    JOIN workspace_modules wm ON wm.module_key = d.module_key
      AND wm.account_id = p_account_id AND wm.status = 'enabled'
    WHERE p_module_key = ANY(d.dependencies)
    LIMIT 1;
    IF dependent_name IS NOT NULL THEN
      RAISE EXCEPTION 'module_has_active_dependents:%', dependent_name USING ERRCODE = '23514';
    END IF;
    audit_action := 'disabled';
    UPDATE workspace_modules
    SET status = 'disabled', enabled_at = NULL, enabled_by_user_id = NULL
    WHERE account_id = p_account_id AND module_key = p_module_key;
  END IF;

  SELECT jsonb_build_object('status', status, 'settings', settings) INTO next_json
  FROM workspace_modules
  WHERE account_id = p_account_id AND module_key = p_module_key;
  IF current_module.module_key IS NOT NULL THEN
    previous_json := jsonb_build_object('status', current_module.status, 'settings', current_module.settings);
  END IF;
  INSERT INTO module_audit_logs (
    account_id, module_key, action, performed_by_user_id, previous_value, new_value
  ) VALUES (
    p_account_id, p_module_key, audit_action, auth.uid(), previous_json, next_json
  );

  INSERT INTO account_modules (account_id, enabled)
  SELECT p_account_id, ARRAY['inbox', 'contacts']::TEXT[]
    || CASE WHEN EXISTS (SELECT 1 FROM workspace_modules WHERE account_id = p_account_id AND module_key = 'agenda' AND status = 'enabled') THEN ARRAY['agenda']::TEXT[] ELSE ARRAY[]::TEXT[] END
    || CASE WHEN EXISTS (SELECT 1 FROM workspace_modules WHERE account_id = p_account_id AND module_key = 'sales' AND status = 'enabled') THEN ARRAY['pipelines']::TEXT[] ELSE ARRAY[]::TEXT[] END
    || CASE WHEN EXISTS (SELECT 1 FROM workspace_modules WHERE account_id = p_account_id AND module_key = 'catalog' AND status = 'enabled') THEN ARRAY['catalog']::TEXT[] ELSE ARRAY[]::TEXT[] END
    || CASE WHEN EXISTS (SELECT 1 FROM workspace_modules WHERE account_id = p_account_id AND module_key = 'broadcasts' AND status = 'enabled') THEN ARRAY['broadcasts']::TEXT[] ELSE ARRAY[]::TEXT[] END
    || CASE WHEN EXISTS (SELECT 1 FROM workspace_modules WHERE account_id = p_account_id AND module_key = 'advanced_automations' AND status = 'enabled') THEN ARRAY['automations']::TEXT[] ELSE ARRAY[]::TEXT[] END
  ON CONFLICT (account_id) DO UPDATE SET enabled = EXCLUDED.enabled;
END;
$$;

REVOKE ALL ON FUNCTION set_workspace_module(UUID, TEXT, BOOLEAN, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION set_workspace_module(UUID, TEXT, BOOLEAN, JSONB) TO authenticated;
