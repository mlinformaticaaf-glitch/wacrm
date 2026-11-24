-- Prices are stored in hundredths of the account currency; historical
-- documents must copy these values instead of referencing the live price.
CREATE TABLE catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('product', 'service')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  description TEXT CHECK (char_length(description) <= 2000),
  category TEXT CHECK (char_length(category) <= 120),
  internal_code TEXT CHECK (char_length(internal_code) <= 120),
  sku TEXT CHECK (char_length(sku) <= 120),
  barcode TEXT CHECK (char_length(barcode) <= 120),
  unit TEXT NOT NULL DEFAULT 'unit' CHECK (char_length(unit) BETWEEN 1 AND 40),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  price_minor BIGINT NOT NULL CHECK (price_minor BETWEEN 0 AND 9000000000000000),
  cost_minor BIGINT CHECK (cost_minor BETWEEN 0 AND 9000000000000000),
  stock_tracked BOOLEAN NOT NULL DEFAULT false,
  stock_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  stock_minimum NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_minimum >= 0),
  duration_minutes INTEGER CHECK (duration_minutes BETWEEN 1 AND 10080),
  image_url TEXT CHECK (char_length(image_url) <= 2048),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id),
  CHECK (item_type = 'product' OR (NOT stock_tracked AND sku IS NULL AND barcode IS NULL AND cost_minor IS NULL))
);
CREATE INDEX catalog_items_account_name_idx ON catalog_items(account_id, name, id);
CREATE INDEX catalog_items_account_type_idx ON catalog_items(account_id, item_type, active);
ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY catalog_read ON catalog_items FOR SELECT USING (is_account_member(account_id));
CREATE POLICY catalog_insert ON catalog_items FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY catalog_update ON catalog_items FOR UPDATE USING (is_account_member(account_id, 'agent')) WITH CHECK (is_account_member(account_id, 'agent'));
CREATE TRIGGER set_updated_at BEFORE UPDATE ON catalog_items FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
