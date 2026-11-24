-- Set the currency for future activity without rewriting historical amounts.
ALTER TABLE accounts ALTER COLUMN default_currency SET DEFAULT 'BRL';
ALTER TABLE deals ALTER COLUMN currency SET DEFAULT 'BRL';
UPDATE accounts SET default_currency = 'BRL' WHERE default_currency IS DISTINCT FROM 'BRL';

CREATE OR REPLACE FUNCTION enforce_brl_currency() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'accounts' THEN
    IF NEW.default_currency IS DISTINCT FROM 'BRL' THEN
      RAISE EXCEPTION 'Account currency must be BRL';
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.currency IS DISTINCT FROM 'BRL' THEN
      RAISE EXCEPTION 'New records must use BRL';
    END IF;
  ELSIF NEW.currency IS DISTINCT FROM OLD.currency THEN
    RAISE EXCEPTION 'The currency of an existing record cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER accounts_brl_currency BEFORE INSERT OR UPDATE OF default_currency ON accounts
  FOR EACH ROW EXECUTE FUNCTION enforce_brl_currency();
CREATE TRIGGER deals_brl_currency BEFORE INSERT OR UPDATE OF currency ON deals
  FOR EACH ROW EXECUTE FUNCTION enforce_brl_currency();
CREATE TRIGGER catalog_brl_currency BEFORE INSERT OR UPDATE OF currency ON catalog_items
  FOR EACH ROW EXECUTE FUNCTION enforce_brl_currency();
