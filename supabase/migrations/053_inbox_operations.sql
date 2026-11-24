CREATE TABLE sla_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  first_response_minutes INTEGER NOT NULL CHECK (first_response_minutes BETWEEN 1 AND 43200),
  reply_minutes INTEGER NOT NULL CHECK (reply_minutes BETWEEN 1 AND 43200),
  business_hours_only BOOLEAN NOT NULL DEFAULT TRUE,
  warning_threshold_percent INTEGER NOT NULL DEFAULT 80
    CHECK (warning_threshold_percent BETWEEN 1 AND 100),
  applies_to_sector_id UUID REFERENCES sectors(id) ON DELETE CASCADE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX sla_policies_one_default_per_account
  ON sla_policies(account_id) WHERE is_default;
CREATE INDEX sla_policies_account_active
  ON sla_policies(account_id, is_active, applies_to_sector_id);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON sla_policies
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE conversations
  ADD COLUMN operational_status TEXT
    CHECK (operational_status IN ('pending', 'open', 'waiting_customer', 'waiting_internal', 'scheduled', 'resolved', 'closed')),
  ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  ADD COLUMN sla_policy_id UUID REFERENCES sla_policies(id) ON DELETE SET NULL,
  ADD COLUMN first_response_due_at TIMESTAMPTZ,
  ADD COLUMN first_response_warning_at TIMESTAMPTZ,
  ADD COLUMN next_response_due_at TIMESTAMPTZ,
  ADD COLUMN next_response_warning_at TIMESTAMPTZ,
  ADD COLUMN first_response_at TIMESTAMPTZ,
  ADD COLUMN next_action_at TIMESTAMPTZ,
  ADD COLUMN next_action_type TEXT
    CHECK (next_action_type IS NULL OR next_action_type IN ('reply_customer', 'call_customer', 'send_quote', 'follow_up', 'schedule', 'internal_task', 'check_payment', 'other')),
  ADD COLUMN next_action_description TEXT
    CHECK (next_action_description IS NULL OR char_length(next_action_description) <= 240),
  ADD COLUMN resolution_reason TEXT
    CHECK (resolution_reason IS NULL OR char_length(resolution_reason) <= 500),
  ADD COLUMN last_customer_message_at TIMESTAMPTZ,
  ADD COLUMN last_agent_message_at TIMESTAMPTZ,
  ADD COLUMN resolved_at TIMESTAMPTZ,
  ADD COLUMN closed_at TIMESTAMPTZ,
  ADD COLUMN sla_paused_at TIMESTAMPTZ;

UPDATE conversations
SET operational_status = CASE status
  WHEN 'closed' THEN 'closed'
  WHEN 'open' THEN 'open'
  ELSE 'pending'
END
WHERE operational_status IS NULL;

ALTER TABLE conversations
  ALTER COLUMN operational_status SET DEFAULT 'pending',
  ALTER COLUMN operational_status SET NOT NULL;

CREATE INDEX conversations_operational_queue
  ON conversations(account_id, operational_status, priority, last_message_at DESC);
CREATE INDEX conversations_sla_due
  ON conversations(account_id, first_response_due_at, next_response_due_at)
  WHERE operational_status NOT IN ('waiting_customer', 'waiting_internal', 'resolved', 'closed');
CREATE INDEX conversations_next_action_due
  ON conversations(account_id, next_action_at)
  WHERE next_action_at IS NOT NULL;

CREATE TABLE conversation_operational_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'automation', 'ai', 'system')),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'created', 'status_changed', 'priority_changed', 'owner_changed',
    'sector_changed', 'next_action_set', 'next_action_completed',
    'sla_breached', 'task_created', 'task_completed'
  )),
  previous_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX conversation_operational_events_timeline
  ON conversation_operational_events(conversation_id, created_at DESC);
CREATE UNIQUE INDEX conversation_operational_events_sla_breach_once
  ON conversation_operational_events(
    conversation_id, event_type,
    (new_value->>'response_type'), (new_value->>'due_at')
  )
  WHERE event_type = 'sla_breached';

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  related_entity_type TEXT CHECK (related_entity_type IS NULL OR related_entity_type IN (
    'deal', 'service_order', 'appointment', 'protocol', 'order'
  )),
  related_entity_id UUID,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 2000),
  due_at TIMESTAMPTZ NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assignee_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'cancelled')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX tasks_account_status_due
  ON tasks(account_id, status, due_at);
CREATE INDEX tasks_conversation
  ON tasks(conversation_id, status, due_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION record_task_operational_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  event_kind TEXT;
  actor_kind TEXT := CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END;
BEGIN
  IF NEW.conversation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    event_kind := 'task_created';
  ELSIF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
    event_kind := 'task_completed';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO conversation_operational_events (
    account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
  ) VALUES (
    NEW.account_id, NEW.conversation_id, actor_kind, auth.uid(), event_kind,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD.status) END,
    jsonb_build_object('task_id', NEW.id, 'title', NEW.title, 'status', NEW.status)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_record_operational_event
  AFTER INSERT OR UPDATE OF status ON tasks
  FOR EACH ROW EXECUTE FUNCTION record_task_operational_event();

ALTER TABLE sla_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_operational_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY sla_policies_select ON sla_policies FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY sla_policies_modify ON sla_policies FOR ALL
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

CREATE POLICY conversation_operational_events_select
  ON conversation_operational_events FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY conversation_operational_events_insert
  ON conversation_operational_events FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE POLICY tasks_select ON tasks FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY tasks_insert ON tasks FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY tasks_update ON tasks FOR UPDATE
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE OR REPLACE FUNCTION add_sla_minutes(
  p_started_at TIMESTAMPTZ,
  p_minutes INTEGER,
  p_business_hours_only BOOLEAN,
  p_timezone TEXT
) RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  local_cursor TIMESTAMP WITHOUT TIME ZONE;
  window_start TIMESTAMP WITHOUT TIME ZONE;
  window_end TIMESTAMP WITHOUT TIME ZONE;
  remaining INTEGER := p_minutes;
  available INTEGER;
  zone_name TEXT := COALESCE(NULLIF(p_timezone, ''), 'UTC');
BEGIN
  IF p_started_at IS NULL OR p_minutes IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_minutes <= 0 THEN
    RETURN p_started_at;
  END IF;
  IF NOT p_business_hours_only THEN
    RETURN p_started_at + make_interval(mins => p_minutes);
  END IF;

  local_cursor := p_started_at AT TIME ZONE zone_name;
  FOR day_offset IN 1..3660 LOOP
    IF EXTRACT(ISODOW FROM local_cursor) > 5 THEN
      local_cursor := date_trunc('day', local_cursor) + INTERVAL '1 day 9 hours';
      CONTINUE;
    END IF;

    window_start := date_trunc('day', local_cursor) + INTERVAL '9 hours';
    window_end := date_trunc('day', local_cursor) + INTERVAL '17 hours';
    IF local_cursor < window_start THEN
      local_cursor := window_start;
    ELSIF local_cursor >= window_end THEN
      local_cursor := date_trunc('day', local_cursor) + INTERVAL '1 day 9 hours';
      CONTINUE;
    END IF;

    available := FLOOR(EXTRACT(EPOCH FROM (window_end - local_cursor)) / 60)::INTEGER;
    IF remaining <= available THEN
      RETURN (local_cursor + make_interval(mins => remaining)) AT TIME ZONE zone_name;
    END IF;

    remaining := remaining - available;
    local_cursor := date_trunc('day', local_cursor) + INTERVAL '1 day 9 hours';
  END LOOP;

  RAISE EXCEPTION 'SLA deadline exceeds supported business-hours range';
END;
$$;

CREATE OR REPLACE FUNCTION business_minutes_between(
  p_started_at TIMESTAMPTZ,
  p_ended_at TIMESTAMPTZ,
  p_business_hours_only BOOLEAN,
  p_timezone TEXT
) RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  local_start TIMESTAMP WITHOUT TIME ZONE;
  local_end TIMESTAMP WITHOUT TIME ZONE;
  day_cursor DATE;
  window_start TIMESTAMP WITHOUT TIME ZONE;
  window_end TIMESTAMP WITHOUT TIME ZONE;
  overlap_start TIMESTAMP WITHOUT TIME ZONE;
  overlap_end TIMESTAMP WITHOUT TIME ZONE;
  total_minutes INTEGER := 0;
  zone_name TEXT := COALESCE(NULLIF(p_timezone, ''), 'UTC');
BEGIN
  IF p_started_at IS NULL OR p_ended_at IS NULL OR p_ended_at <= p_started_at THEN
    RETURN 0;
  END IF;
  IF NOT p_business_hours_only THEN
    RETURN FLOOR(EXTRACT(EPOCH FROM (p_ended_at - p_started_at)) / 60)::INTEGER;
  END IF;

  local_start := p_started_at AT TIME ZONE zone_name;
  local_end := p_ended_at AT TIME ZONE zone_name;
  day_cursor := local_start::DATE;
  WHILE day_cursor <= local_end::DATE LOOP
    IF EXTRACT(ISODOW FROM day_cursor) <= 5 THEN
      window_start := day_cursor + TIME '09:00';
      window_end := day_cursor + TIME '17:00';
      overlap_start := GREATEST(local_start, window_start);
      overlap_end := LEAST(local_end, window_end);
      IF overlap_end > overlap_start THEN
        total_minutes := total_minutes
          + FLOOR(EXTRACT(EPOCH FROM (overlap_end - overlap_start)) / 60)::INTEGER;
      END IF;
    END IF;
    day_cursor := day_cursor + 1;
  END LOOP;
  RETURN total_minutes;
END;
$$;

CREATE OR REPLACE FUNCTION sync_conversation_operational_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  policy_row sla_policies%ROWTYPE;
  timezone_name TEXT := 'America/Sao_Paulo';
  paused_minutes INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.operational_status IS NULL OR NEW.operational_status = 'pending' THEN
      NEW.operational_status := CASE NEW.status
        WHEN 'closed' THEN 'closed'
        WHEN 'open' THEN 'open'
        ELSE 'pending'
      END;
    END IF;
    IF NEW.sla_policy_id IS NULL THEN
      SELECT * INTO policy_row
      FROM sla_policies
      WHERE account_id = NEW.account_id AND is_active
        AND (applies_to_sector_id = NEW.sector_id OR is_default)
      ORDER BY (applies_to_sector_id = NEW.sector_id) DESC, is_default DESC
      LIMIT 1;
      NEW.sla_policy_id := policy_row.id;
    END IF;
    NEW.status := CASE
      WHEN NEW.operational_status IN ('resolved', 'closed') THEN 'closed'
      WHEN NEW.operational_status IN ('pending') THEN 'pending'
      ELSE 'open'
    END;
    IF NEW.operational_status = 'resolved' THEN
      NEW.resolved_at := COALESCE(NEW.resolved_at, NOW());
    ELSIF NEW.operational_status = 'closed' THEN
      NEW.closed_at := COALESCE(NEW.closed_at, NOW());
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.operational_status IS NOT DISTINCT FROM OLD.operational_status THEN
    NEW.operational_status := CASE NEW.status
      WHEN 'closed' THEN 'closed'
      WHEN 'open' THEN CASE
        WHEN OLD.operational_status IN ('pending', 'resolved', 'closed') THEN 'open'
        ELSE OLD.operational_status
      END
      ELSE 'pending'
    END;
  ELSIF NEW.operational_status IS DISTINCT FROM OLD.operational_status THEN
    NEW.status := CASE
      WHEN NEW.operational_status IN ('resolved', 'closed') THEN 'closed'
      WHEN NEW.operational_status = 'pending' THEN 'pending'
      ELSE 'open'
    END;
  END IF;

  IF NEW.sector_id IS DISTINCT FROM OLD.sector_id THEN
    SELECT * INTO policy_row
    FROM sla_policies
    WHERE account_id = NEW.account_id AND is_active
      AND (applies_to_sector_id = NEW.sector_id OR is_default)
    ORDER BY (applies_to_sector_id = NEW.sector_id) DESC, is_default DESC
    LIMIT 1;
    NEW.sla_policy_id := policy_row.id;
  END IF;

  IF NEW.operational_status IS DISTINCT FROM OLD.operational_status THEN
    IF NEW.operational_status IN ('waiting_customer', 'waiting_internal') THEN
      NEW.sla_paused_at := COALESCE(OLD.sla_paused_at, NOW());
    ELSIF OLD.operational_status IN ('waiting_customer', 'waiting_internal')
          AND NEW.operational_status NOT IN ('resolved', 'closed') THEN
      SELECT * INTO policy_row FROM sla_policies WHERE id = NEW.sla_policy_id;
      SELECT COALESCE(
        (SELECT timezone FROM account_business_settings WHERE account_id = NEW.account_id),
        'America/Sao_Paulo'
      ) INTO timezone_name;
      paused_minutes := business_minutes_between(
        OLD.sla_paused_at, NOW(), COALESCE(policy_row.business_hours_only, FALSE), timezone_name
      );
      NEW.first_response_due_at := add_sla_minutes(
        OLD.first_response_due_at, paused_minutes, COALESCE(policy_row.business_hours_only, FALSE), timezone_name
      );
      NEW.first_response_warning_at := add_sla_minutes(
        OLD.first_response_warning_at, paused_minutes, COALESCE(policy_row.business_hours_only, FALSE), timezone_name
      );
      NEW.next_response_due_at := add_sla_minutes(
        OLD.next_response_due_at, paused_minutes, COALESCE(policy_row.business_hours_only, FALSE), timezone_name
      );
      NEW.next_response_warning_at := add_sla_minutes(
        OLD.next_response_warning_at, paused_minutes, COALESCE(policy_row.business_hours_only, FALSE), timezone_name
      );
      NEW.sla_paused_at := NULL;
    END IF;

    IF NEW.operational_status IN ('resolved', 'closed') THEN
      NEW.first_response_due_at := NULL;
      NEW.first_response_warning_at := NULL;
      NEW.next_response_due_at := NULL;
      NEW.next_response_warning_at := NULL;
    END IF;
    NEW.resolved_at := CASE WHEN NEW.operational_status = 'resolved' THEN NOW() ELSE NULL END;
    NEW.closed_at := CASE WHEN NEW.operational_status = 'closed' THEN NOW() ELSE NULL END;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER conversations_sync_operational_status
  BEFORE INSERT OR UPDATE OF status, operational_status, sector_id ON conversations
  FOR EACH ROW EXECUTE FUNCTION sync_conversation_operational_status();

CREATE OR REPLACE FUNCTION record_conversation_operational_events()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_kind TEXT := CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'user' END;
  actor UUID := auth.uid();
  action_event_type TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, 'created',
      jsonb_build_object('status', NEW.operational_status)
    );
    RETURN NEW;
  END IF;

  IF NEW.operational_status IS DISTINCT FROM OLD.operational_status THEN
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, 'status_changed',
      to_jsonb(OLD.operational_status), to_jsonb(NEW.operational_status)
    );
  END IF;
  IF NEW.priority IS DISTINCT FROM OLD.priority THEN
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, 'priority_changed',
      to_jsonb(OLD.priority), to_jsonb(NEW.priority)
    );
  END IF;
  IF NEW.assigned_agent_id IS DISTINCT FROM OLD.assigned_agent_id THEN
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, 'owner_changed',
      to_jsonb(OLD.assigned_agent_id), to_jsonb(NEW.assigned_agent_id)
    );
  END IF;
  IF NEW.sector_id IS DISTINCT FROM OLD.sector_id THEN
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, 'sector_changed',
      to_jsonb(OLD.sector_id), to_jsonb(NEW.sector_id)
    );
  END IF;
  IF NEW.next_action_at IS DISTINCT FROM OLD.next_action_at
     OR NEW.next_action_type IS DISTINCT FROM OLD.next_action_type
     OR NEW.next_action_description IS DISTINCT FROM OLD.next_action_description THEN
    action_event_type := CASE
      WHEN NEW.next_action_at IS NULL
        AND NEW.next_action_type IS NULL
        AND NEW.next_action_description IS NULL
        AND (OLD.next_action_at IS NOT NULL OR OLD.next_action_type IS NOT NULL OR OLD.next_action_description IS NOT NULL)
      THEN 'next_action_completed'
      ELSE 'next_action_set'
    END;
    INSERT INTO conversation_operational_events (
      account_id, conversation_id, actor_type, actor_id, event_type, previous_value, new_value
    ) VALUES (
      NEW.account_id, NEW.id, actor_kind, actor, action_event_type,
      jsonb_build_object(
        'at', OLD.next_action_at, 'type', OLD.next_action_type,
        'description', OLD.next_action_description
      ),
      jsonb_build_object(
        'at', NEW.next_action_at, 'type', NEW.next_action_type,
        'description', NEW.next_action_description
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER conversations_record_operational_events
  AFTER INSERT OR UPDATE OF operational_status, priority, assigned_agent_id, sector_id,
    next_action_at, next_action_type, next_action_description ON conversations
  FOR EACH ROW EXECUTE FUNCTION record_conversation_operational_events();

CREATE OR REPLACE FUNCTION apply_message_to_conversation_sla()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conversation_row conversations%ROWTYPE;
  policy_row sla_policies%ROWTYPE;
  timezone_name TEXT := 'America/Sao_Paulo';
  first_due TIMESTAMPTZ;
  first_warning TIMESTAMPTZ;
  next_due TIMESTAMPTZ;
  next_warning TIMESTAMPTZ;
BEGIN
  IF NEW.sender_type NOT IN ('customer', 'agent') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO conversation_row
  FROM conversations
  WHERE id = NEW.conversation_id
  FOR UPDATE;
  IF NOT FOUND OR conversation_row.operational_status IN ('resolved', 'closed') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO policy_row
  FROM sla_policies
  WHERE account_id = conversation_row.account_id
    AND is_active
    AND (id = conversation_row.sla_policy_id
      OR applies_to_sector_id = conversation_row.sector_id
      OR is_default)
  ORDER BY (applies_to_sector_id = conversation_row.sector_id) DESC, is_default DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    (SELECT timezone FROM account_business_settings WHERE account_id = conversation_row.account_id),
    'America/Sao_Paulo'
  ) INTO timezone_name;

  IF NEW.sender_type = 'customer' THEN
    IF conversation_row.operational_status = 'waiting_customer' THEN
      UPDATE conversations
      SET operational_status = 'open'
      WHERE id = conversation_row.id;
      conversation_row.operational_status := 'open';
    END IF;

    IF conversation_row.operational_status IN ('waiting_internal', 'resolved', 'closed') THEN
      UPDATE conversations
      SET last_customer_message_at = NEW.created_at
      WHERE id = conversation_row.id;
      RETURN NEW;
    END IF;

    first_due := conversation_row.first_response_due_at;
    IF conversation_row.first_response_at IS NULL AND first_due IS NULL THEN
      first_due := add_sla_minutes(
        NEW.created_at, policy_row.first_response_minutes,
        policy_row.business_hours_only, timezone_name
      );
      first_warning := add_sla_minutes(
        NEW.created_at,
        FLOOR(policy_row.first_response_minutes * policy_row.warning_threshold_percent / 100.0)::INTEGER,
        policy_row.business_hours_only, timezone_name
      );
    ELSE
      first_warning := conversation_row.first_response_warning_at;
    END IF;
    next_due := add_sla_minutes(
      NEW.created_at, policy_row.reply_minutes,
      policy_row.business_hours_only, timezone_name
    );
    next_warning := add_sla_minutes(
      NEW.created_at,
      FLOOR(policy_row.reply_minutes * policy_row.warning_threshold_percent / 100.0)::INTEGER,
      policy_row.business_hours_only, timezone_name
    );

    UPDATE conversations
    SET sla_policy_id = policy_row.id,
        first_response_due_at = first_due,
        first_response_warning_at = first_warning,
        next_response_due_at = next_due,
        next_response_warning_at = next_warning,
        last_customer_message_at = NEW.created_at
    WHERE id = conversation_row.id;
  ELSE
    UPDATE conversations
    SET sla_policy_id = policy_row.id,
        first_response_at = CASE
          WHEN first_response_at IS NULL
            AND conversation_row.last_customer_message_at IS NOT NULL
            AND NEW.created_at >= conversation_row.last_customer_message_at
          THEN NEW.created_at
          ELSE first_response_at
        END,
        last_agent_message_at = NEW.created_at,
        next_response_due_at = NULL,
        next_response_warning_at = NULL
    WHERE id = conversation_row.id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER messages_apply_conversation_sla
  AFTER INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION apply_message_to_conversation_sla();

CREATE OR REPLACE FUNCTION create_default_sla_policy_for_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO sla_policies (
    account_id, name, first_response_minutes, reply_minutes,
    business_hours_only, warning_threshold_percent, is_default, created_by_user_id
  ) VALUES (
    NEW.id, 'SLA padrão de atendimento', 60, 120, TRUE, 80, TRUE, NEW.owner_user_id
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER accounts_create_default_sla_policy
  AFTER INSERT ON accounts
  FOR EACH ROW EXECUTE FUNCTION create_default_sla_policy_for_account();

INSERT INTO sla_policies (
  account_id, name, first_response_minutes, reply_minutes,
  business_hours_only, warning_threshold_percent, is_default, created_by_user_id
)
SELECT a.id, 'SLA padrão de atendimento', 60, 120, TRUE, 80, TRUE, a.owner_user_id
FROM accounts a
WHERE NOT EXISTS (
  SELECT 1 FROM sla_policies p
  WHERE p.account_id = a.id AND p.is_default
);

UPDATE conversations c
SET sla_policy_id = p.id
FROM sla_policies p
WHERE p.account_id = c.account_id
  AND p.is_default
  AND c.sla_policy_id IS NULL;

WITH message_times AS (
  SELECT conversation_id,
    MIN(created_at) FILTER (WHERE sender_type = 'customer') AS first_customer_at,
    MAX(created_at) FILTER (WHERE sender_type = 'customer') AS last_customer_at,
    MAX(created_at) FILTER (WHERE sender_type = 'agent') AS last_agent_at
  FROM messages
  GROUP BY conversation_id
), first_responses AS (
  SELECT m.conversation_id, MIN(m.created_at) AS first_response_at
  FROM messages m
  JOIN message_times mt ON mt.conversation_id = m.conversation_id
  WHERE m.sender_type = 'agent'
    AND mt.first_customer_at IS NOT NULL
    AND m.created_at >= mt.first_customer_at
  GROUP BY m.conversation_id
)
UPDATE conversations c
SET last_customer_message_at = mt.last_customer_at,
    last_agent_message_at = mt.last_agent_at,
    first_response_at = fr.first_response_at,
    first_response_due_at = CASE
      WHEN mt.first_customer_at IS NOT NULL AND fr.first_response_at IS NULL
        THEN (
          SELECT add_sla_minutes(
            mt.first_customer_at, p.first_response_minutes, p.business_hours_only,
            COALESCE(bs.timezone, 'America/Sao_Paulo')
          )
          FROM sla_policies p
          LEFT JOIN account_business_settings bs ON bs.account_id = c.account_id
          WHERE p.id = c.sla_policy_id
        )
      ELSE NULL
    END,
    next_response_due_at = CASE
      WHEN mt.last_customer_at IS NOT NULL
        AND (mt.last_agent_at IS NULL OR mt.last_customer_at > mt.last_agent_at)
        AND c.operational_status NOT IN ('waiting_customer', 'waiting_internal', 'resolved', 'closed')
        THEN (
          SELECT add_sla_minutes(
            mt.last_customer_at, p.reply_minutes, p.business_hours_only,
            COALESCE(bs.timezone, 'America/Sao_Paulo')
          )
          FROM sla_policies p
          LEFT JOIN account_business_settings bs ON bs.account_id = c.account_id
          WHERE p.id = c.sla_policy_id
        )
      ELSE NULL
    END,
    first_response_warning_at = CASE
      WHEN mt.first_customer_at IS NOT NULL AND fr.first_response_at IS NULL
        THEN (
          SELECT add_sla_minutes(
            mt.first_customer_at,
            FLOOR(p.first_response_minutes * p.warning_threshold_percent / 100.0)::INTEGER,
            p.business_hours_only, COALESCE(bs.timezone, 'America/Sao_Paulo')
          )
          FROM sla_policies p
          LEFT JOIN account_business_settings bs ON bs.account_id = c.account_id
          WHERE p.id = c.sla_policy_id
        )
      ELSE NULL
    END,
    next_response_warning_at = CASE
      WHEN mt.last_customer_at IS NOT NULL
        AND (mt.last_agent_at IS NULL OR mt.last_customer_at > mt.last_agent_at)
        AND c.operational_status NOT IN ('waiting_customer', 'waiting_internal', 'resolved', 'closed')
        THEN (
          SELECT add_sla_minutes(
            mt.last_customer_at,
            FLOOR(p.reply_minutes * p.warning_threshold_percent / 100.0)::INTEGER,
            p.business_hours_only, COALESCE(bs.timezone, 'America/Sao_Paulo')
          )
          FROM sla_policies p
          LEFT JOIN account_business_settings bs ON bs.account_id = c.account_id
          WHERE p.id = c.sla_policy_id
        )
      ELSE NULL
    END
FROM message_times mt
LEFT JOIN first_responses fr ON fr.conversation_id = mt.conversation_id
WHERE c.id = mt.conversation_id;

CREATE OR REPLACE FUNCTION record_due_sla_breaches()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_count INTEGER;
  total_inserted INTEGER := 0;
BEGIN
  INSERT INTO conversation_operational_events (
    account_id, conversation_id, actor_type, event_type, new_value
  )
  SELECT c.account_id, c.id, 'system', 'sla_breached',
    jsonb_build_object('response_type', 'first_response', 'due_at', c.first_response_due_at)
  FROM conversations c
  WHERE c.first_response_at IS NULL
    AND c.first_response_due_at < NOW()
    AND c.operational_status NOT IN ('waiting_customer', 'waiting_internal', 'resolved', 'closed')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  total_inserted := total_inserted + inserted_count;

  INSERT INTO conversation_operational_events (
    account_id, conversation_id, actor_type, event_type, new_value
  )
  SELECT c.account_id, c.id, 'system', 'sla_breached',
    jsonb_build_object('response_type', 'next_response', 'due_at', c.next_response_due_at)
  FROM conversations c
  WHERE c.next_response_due_at < NOW()
    AND c.operational_status NOT IN ('waiting_customer', 'waiting_internal', 'resolved', 'closed')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  total_inserted := total_inserted + inserted_count;

  RETURN total_inserted;
END;
$$;

REVOKE ALL ON FUNCTION record_due_sla_breaches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_due_sla_breaches() TO service_role;
