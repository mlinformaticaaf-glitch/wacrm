-- Resources are scoped to an account; appointments without a resource retain
-- their existing behaviour. The exclusion constraint is concurrency-safe.
CREATE EXTENSION IF NOT EXISTS btree_gist;
SET LOCAL search_path = public, extensions;

CREATE TABLE business_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, id)
);
CREATE INDEX business_resources_account_idx ON business_resources(account_id, name);
ALTER TABLE business_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY resources_read ON business_resources FOR SELECT USING (is_account_member(account_id));
CREATE POLICY resources_insert ON business_resources FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY resources_update ON business_resources FOR UPDATE USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));

ALTER TABLE appointments ADD COLUMN resource_id UUID;
ALTER TABLE appointments ADD CONSTRAINT appointments_resource_account_fk
  FOREIGN KEY (account_id, resource_id) REFERENCES business_resources(account_id, id);
ALTER TABLE appointments ADD CONSTRAINT appointments_resource_no_overlap
  EXCLUDE USING gist (account_id WITH =, resource_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
  WHERE (resource_id IS NOT NULL AND status IN ('scheduled', 'completed'));
