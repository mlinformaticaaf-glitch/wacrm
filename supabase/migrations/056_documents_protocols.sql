UPDATE module_definitions
SET
  is_available = TRUE,
  routes = '{/protocols}',
  entities = '{protocols,protocol_events}',
  inbox_actions = '{create_protocol}'
WHERE module_key = 'documents_protocols';

CREATE TABLE protocols (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL,
  conversation_id UUID,
  contact_name_snapshot TEXT NOT NULL CHECK (char_length(contact_name_snapshot) <= 160),
  protocol_number TEXT CHECK (protocol_number IS NULL OR char_length(protocol_number) <= 80),
  act_type TEXT NOT NULL CHECK (char_length(trim(act_type)) BETWEEN 1 AND 160),
  interested_party TEXT CHECK (interested_party IS NULL OR char_length(interested_party) <= 160),
  required_documents JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(required_documents) = 'array' AND jsonb_array_length(required_documents) <= 50),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 4000),
  status TEXT NOT NULL DEFAULT 'received' CHECK (
    status IN ('received', 'document_check', 'requirement_sent', 'waiting_customer', 'processing', 'ready_for_pickup', 'completed', 'archived', 'cancelled')
  ),
  due_at TIMESTAMPTZ,
  fee_minor BIGINT CHECK (fee_minor BETWEEN 0 AND 9000000000000000),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency ~ '^[A-Z]{3}$'),
  owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contact_id) REFERENCES contacts(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, conversation_id) REFERENCES conversations(account_id, id) ON DELETE SET NULL (conversation_id)
);

CREATE INDEX protocols_account_status_created
  ON protocols(account_id, status, created_at DESC);
CREATE UNIQUE INDEX protocols_account_number_unique
  ON protocols(account_id, protocol_number) WHERE protocol_number IS NOT NULL;
CREATE INDEX protocols_account_contact
  ON protocols(account_id, contact_id, created_at DESC);

ALTER TABLE protocols ENABLE ROW LEVEL SECURITY;
CREATE POLICY protocols_read ON protocols
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY protocols_insert ON protocols
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY protocols_update ON protocols
  FOR UPDATE USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE TRIGGER protocols_module_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON protocols
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('documents_protocols');
CREATE TRIGGER protocols_updated_at
  BEFORE UPDATE ON protocols
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE protocol_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  protocol_id UUID NOT NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'updated')),
  previous_value JSONB,
  new_value JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (account_id, protocol_id) REFERENCES protocols(account_id, id) ON DELETE CASCADE
);
CREATE INDEX protocol_events_timeline
  ON protocol_events(account_id, protocol_id, created_at DESC);
ALTER TABLE protocol_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY protocol_events_read ON protocol_events
  FOR SELECT USING (is_account_member(account_id));

CREATE OR REPLACE FUNCTION record_protocol_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO protocol_events (
    account_id, protocol_id, actor_user_id, event_type, previous_value, new_value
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
CREATE TRIGGER protocols_record_event
  AFTER INSERT OR UPDATE ON protocols
  FOR EACH ROW EXECUTE FUNCTION record_protocol_event();
