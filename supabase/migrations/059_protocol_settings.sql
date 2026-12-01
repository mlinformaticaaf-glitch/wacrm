UPDATE module_definitions
SET default_settings = '{
  "protocolTypes": ["Registro", "Certidão", "Autenticação"],
  "defaultDeadlineDays": 7,
  "numberingPrefix": "PROT-"
}'::jsonb
WHERE module_key = 'documents_protocols';

UPDATE workspace_modules wm
SET settings = d.default_settings || wm.settings
FROM module_definitions d
WHERE d.module_key = 'documents_protocols'
  AND wm.module_key = d.module_key;

CREATE TABLE protocol_number_counters (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  next_number BIGINT NOT NULL DEFAULT 1 CHECK (next_number BETWEEN 1 AND 9000000000000000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE protocol_number_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION reserve_protocol_number(p_account_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reserved_number BIGINT;
  numbering_prefix TEXT;
  candidate TEXT;
BEGIN
  IF auth.uid() IS NULL
     OR NOT is_account_member(p_account_id, 'agent')
     OR NOT is_workspace_module_enabled(p_account_id, 'documents_protocols') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(settings->>'numberingPrefix', 'PROT-')
    INTO numbering_prefix
    FROM workspace_modules
    WHERE account_id = p_account_id
      AND module_key = 'documents_protocols'
      AND status = 'enabled';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  LOOP
    INSERT INTO protocol_number_counters (account_id, next_number)
    VALUES (p_account_id, 2)
    ON CONFLICT (account_id) DO UPDATE
      SET next_number = protocol_number_counters.next_number + 1,
          updated_at = NOW()
    RETURNING protocol_number_counters.next_number - 1 INTO reserved_number;

    IF reserved_number > 9000000000000000 THEN
      RAISE EXCEPTION 'protocol_number_sequence_exhausted' USING ERRCODE = '22003';
    END IF;
    candidate := numbering_prefix || CASE
      WHEN length(reserved_number::TEXT) < 6 THEN lpad(reserved_number::TEXT, 6, '0')
      ELSE reserved_number::TEXT
    END;
    IF NOT EXISTS (
      SELECT 1 FROM protocols
      WHERE account_id = p_account_id AND protocol_number = candidate
    ) THEN
      RETURN candidate;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION reserve_protocol_number(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reserve_protocol_number(UUID) TO authenticated;
