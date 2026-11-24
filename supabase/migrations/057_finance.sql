UPDATE module_definitions
SET
  is_available = TRUE,
  routes = '{/finance}',
  entities = '{finance_entries,finance_entry_events}',
  permissions = '{financial.view,financial.create,financial.edit}',
  metrics = '{income,expenses,receivables,payables}'
WHERE module_key = 'finance';

INSERT INTO module_permissions (module_key, permission_key, name, description)
VALUES
  ('finance', 'financial.create', 'financial.create', 'Create finance entries.')
ON CONFLICT (permission_key) DO NOTHING;

CREATE TABLE finance_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID,
  contact_name_snapshot TEXT CHECK (contact_name_snapshot IS NULL OR char_length(contact_name_snapshot) <= 160),
  direction TEXT NOT NULL CHECK (direction IN ('income', 'expense')),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 240),
  category TEXT CHECK (category IS NULL OR char_length(category) <= 80),
  amount_minor BIGINT NOT NULL CHECK (amount_minor BETWEEN 1 AND 9000000000000000),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  due_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  payment_method TEXT CHECK (payment_method IS NULL OR char_length(payment_method) <= 80),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contact_id) REFERENCES contacts(account_id, id) ON DELETE SET NULL (contact_id)
);

CREATE INDEX finance_entries_account_created
  ON finance_entries(account_id, created_at DESC);
CREATE INDEX finance_entries_account_status_due
  ON finance_entries(account_id, status, due_at);
CREATE INDEX finance_entries_account_direction
  ON finance_entries(account_id, direction, created_at DESC);

ALTER TABLE finance_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_entries_read ON finance_entries
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY finance_entries_insert ON finance_entries
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY finance_entries_update ON finance_entries
  FOR UPDATE USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE TRIGGER finance_entries_module_write_guard
  BEFORE INSERT OR UPDATE OR DELETE ON finance_entries
  FOR EACH ROW EXECUTE FUNCTION guard_workspace_module_write('finance');
CREATE TRIGGER finance_entries_updated_at
  BEFORE UPDATE ON finance_entries
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE finance_entry_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'updated')),
  previous_value JSONB,
  new_value JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (account_id, entry_id) REFERENCES finance_entries(account_id, id) ON DELETE CASCADE
);
CREATE INDEX finance_entry_events_timeline
  ON finance_entry_events(account_id, entry_id, created_at DESC);
ALTER TABLE finance_entry_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_entry_events_read ON finance_entry_events
  FOR SELECT USING (is_account_member(account_id));

CREATE OR REPLACE FUNCTION record_finance_entry_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO finance_entry_events (
    account_id, entry_id, actor_user_id, event_type, previous_value, new_value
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
CREATE TRIGGER finance_entries_record_event
  AFTER INSERT OR UPDATE ON finance_entries
  FOR EACH ROW EXECUTE FUNCTION record_finance_entry_event();
