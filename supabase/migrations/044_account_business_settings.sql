-- A database check also covers direct authenticated Supabase writes.
CREATE FUNCTION valid_business_timezone(value TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = value);
$$;

-- Optional per-account business profile. Existing accounts retain their current
-- behaviour until an administrator chooses to configure one.
CREATE TABLE account_business_settings (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  segment TEXT NOT NULL CHECK (segment IN ('retail', 'clinic', 'services', 'repair', 'beauty', 'mixed', 'custom')),
  legal_name TEXT CHECK (char_length(legal_name) <= 160),
  tax_id TEXT CHECK (char_length(tax_id) <= 32),
  description TEXT CHECK (char_length(description) <= 2000),
  phone TEXT CHECK (char_length(phone) <= 40),
  email TEXT CHECK (char_length(email) <= 254),
  address TEXT CHECK (char_length(address) <= 500),
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo' CHECK (char_length(timezone) <= 100 AND valid_business_timezone(timezone)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE account_business_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY business_settings_read ON account_business_settings FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY business_settings_insert ON account_business_settings FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY business_settings_update ON account_business_settings FOR UPDATE
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));
CREATE TRIGGER set_updated_at BEFORE UPDATE ON account_business_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
