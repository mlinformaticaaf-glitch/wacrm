CREATE TABLE account_modules (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  enabled TEXT[] NOT NULL CHECK (enabled <@ ARRAY['inbox','contacts','agenda','pipelines','broadcasts','automations','catalog']::text[])
    CHECK (NOT (enabled && ARRAY['inbox','agenda']::text[]) OR 'contacts' = ANY(enabled)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE account_modules ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_modules_read ON account_modules FOR SELECT USING (is_account_member(account_id));
CREATE POLICY account_modules_insert ON account_modules FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY account_modules_update ON account_modules FOR UPDATE USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));
CREATE TRIGGER set_updated_at BEFORE UPDATE ON account_modules FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
