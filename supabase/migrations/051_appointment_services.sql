-- One optional catalog service per appointment. Snapshots are assigned by
-- the database and are not rewritten when the catalog later changes.
ALTER TABLE appointments
  ADD COLUMN service_id UUID,
  ADD COLUMN service_name_snapshot TEXT,
  ADD COLUMN service_price_minor_snapshot BIGINT,
  ADD COLUMN service_duration_minutes_snapshot INTEGER;

ALTER TABLE appointments ADD CONSTRAINT appointments_service_account_fk
  FOREIGN KEY (account_id, service_id) REFERENCES catalog_items(account_id, id);
CREATE INDEX appointments_service_idx ON appointments(account_id, service_id) WHERE service_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_appointment_service_snapshot()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE item catalog_items%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.service_id IS NOT DISTINCT FROM OLD.service_id
     AND NEW.account_id IS NOT DISTINCT FROM OLD.account_id THEN
    NEW.service_name_snapshot := OLD.service_name_snapshot;
    NEW.service_price_minor_snapshot := OLD.service_price_minor_snapshot;
    NEW.service_duration_minutes_snapshot := OLD.service_duration_minutes_snapshot;
  ELSIF NEW.service_id IS NULL THEN
    NEW.service_name_snapshot := NULL;
    NEW.service_price_minor_snapshot := NULL;
    NEW.service_duration_minutes_snapshot := NULL;
  ELSE
    SELECT * INTO item FROM catalog_items
      WHERE id = NEW.service_id AND account_id = NEW.account_id
        AND item_type = 'service' AND active AND currency = 'BRL';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid appointment service' USING ERRCODE = '23514';
    END IF;
    NEW.service_name_snapshot := item.name;
    NEW.service_price_minor_snapshot := item.price_minor;
    NEW.service_duration_minutes_snapshot := item.duration_minutes;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER appointment_service_snapshot
  BEFORE INSERT OR UPDATE OF account_id, service_id, service_name_snapshot,
    service_price_minor_snapshot, service_duration_minutes_snapshot ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.set_appointment_service_snapshot();
