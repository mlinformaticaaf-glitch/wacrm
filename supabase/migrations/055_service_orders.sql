UPDATE module_definitions
SET
  is_available = TRUE,
  routes = '{/service-orders}',
  inbox_actions = '{create_service_order}'
WHERE module_key = 'service_orders';

CREATE TABLE service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL,
  conversation_id UUID,
  contact_name_snapshot TEXT NOT NULL CHECK (char_length(contact_name_snapshot) <= 160),
  equipment TEXT NOT NULL CHECK (char_length(trim(equipment)) BETWEEN 1 AND 160),
  brand TEXT CHECK (char_length(brand) <= 120),
  model TEXT CHECK (char_length(model) <= 120),
  serial_number TEXT CHECK (char_length(serial_number) <= 120),
  reported_issue TEXT NOT NULL CHECK (char_length(trim(reported_issue)) BETWEEN 1 AND 4000),
  diagnosis TEXT CHECK (char_length(diagnosis) <= 4000),
  status TEXT NOT NULL DEFAULT 'received' CHECK (
    status IN ('received', 'diagnosing', 'awaiting_approval', 'waiting_parts', 'in_repair', 'ready_for_pickup', 'delivered', 'cancelled')
  ),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  estimate_minor BIGINT CHECK (estimate_minor BETWEEN 0 AND 9000000000000000),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency ~ '^[A-Z]{3}$'),
  due_at TIMESTAMPTZ,
  owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contact_id) REFERENCES contacts(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, conversation_id) REFERENCES conversations(account_id, id) ON DELETE SET NULL (conversation_id)
);

CREATE INDEX service_orders_account_status_created
  ON service_orders(account_id, status, created_at DESC);
CREATE INDEX service_orders_account_contact
  ON service_orders(account_id, contact_id, created_at DESC);

ALTER TABLE service_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_orders_read ON service_orders
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY service_orders_insert ON service_orders
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY service_orders_update ON service_orders
  FOR UPDATE USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

CREATE TRIGGER service_orders_module_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON service_orders
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('service_orders');
CREATE TRIGGER service_orders_updated_at
  BEFORE UPDATE ON service_orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE service_order_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  service_order_id UUID NOT NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'updated')),
  previous_value JSONB,
  new_value JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (account_id, service_order_id) REFERENCES service_orders(account_id, id) ON DELETE CASCADE
);
CREATE INDEX service_order_events_timeline
  ON service_order_events(account_id, service_order_id, created_at DESC);
ALTER TABLE service_order_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_order_events_read ON service_order_events
  FOR SELECT USING (is_account_member(account_id));

CREATE OR REPLACE FUNCTION record_service_order_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO service_order_events (
    account_id, service_order_id, actor_user_id, event_type, previous_value, new_value
  ) VALUES (
    NEW.account_id,
    NEW.id,
    auth.uid(),
    CASE WHEN TG_OP = 'INSERT' THEN 'created' ELSE 'updated' END,
    CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
    to_jsonb(NEW)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER service_orders_record_event
  AFTER INSERT OR UPDATE ON service_orders
  FOR EACH ROW EXECUTE FUNCTION record_service_order_event();
