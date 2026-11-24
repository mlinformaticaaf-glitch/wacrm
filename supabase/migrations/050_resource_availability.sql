-- Optional weekly availability and one-off blocks. Existing resources with no
-- settings remain unrestricted; adding a schedule never changes existing data.
SET LOCAL search_path = public, extensions;
CREATE TABLE public.resource_availability_settings (
  account_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, resource_id),
  FOREIGN KEY (account_id, resource_id) REFERENCES public.business_resources(account_id, id) ON DELETE CASCADE
);
CREATE TABLE public.resource_availability_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute integer NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute integer NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  CHECK (end_minute > start_minute),
  FOREIGN KEY (account_id, resource_id) REFERENCES public.business_resources(account_id, id) ON DELETE CASCADE,
  EXCLUDE USING gist (account_id WITH =, resource_id WITH =, weekday WITH =, int4range(start_minute, end_minute, '[)') WITH &&)
);
CREATE TABLE public.resource_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text CHECK (char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  FOREIGN KEY (account_id, resource_id) REFERENCES public.business_resources(account_id, id) ON DELETE CASCADE
);
CREATE INDEX resource_blocks_lookup ON public.resource_blocks(account_id, resource_id, starts_at);
ALTER TABLE public.resource_availability_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_availability_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY resource_availability_settings_read ON public.resource_availability_settings FOR SELECT USING (public.is_account_member(account_id));
CREATE POLICY resource_availability_windows_read ON public.resource_availability_windows FOR SELECT USING (public.is_account_member(account_id));
CREATE POLICY resource_blocks_read ON public.resource_blocks FOR SELECT USING (public.is_account_member(account_id));
CREATE POLICY resource_blocks_insert ON public.resource_blocks FOR INSERT WITH CHECK (public.is_account_member(account_id, 'admin'));
CREATE POLICY resource_blocks_update ON public.resource_blocks FOR UPDATE USING (public.is_account_member(account_id, 'admin')) WITH CHECK (public.is_account_member(account_id, 'admin'));
CREATE POLICY resource_blocks_delete ON public.resource_blocks FOR DELETE USING (public.is_account_member(account_id, 'admin'));
REVOKE INSERT, UPDATE, DELETE ON public.resource_availability_settings, public.resource_availability_windows FROM anon, authenticated;

-- Serializes availability changes, appointments and blocks for one resource.
CREATE OR REPLACE FUNCTION public.lock_agenda_resource(p_resource uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog AS $$
  SELECT pg_advisory_xact_lock(hashtextextended(p_resource::text, 87341));
$$;
REVOKE ALL ON FUNCTION public.lock_agenda_resource(uuid) FROM PUBLIC;

-- Privileged/background writes must serialize with appointments too.
CREATE OR REPLACE FUNCTION public.lock_availability_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.lock_agenda_resource(OLD.resource_id);
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.resource_id IS DISTINCT FROM NEW.resource_id THEN
    PERFORM public.lock_agenda_resource(least(OLD.resource_id, NEW.resource_id));
    PERFORM public.lock_agenda_resource(greatest(OLD.resource_id, NEW.resource_id));
  ELSE
    PERFORM public.lock_agenda_resource(NEW.resource_id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lock_availability_settings BEFORE INSERT OR UPDATE OR DELETE ON public.resource_availability_settings
  FOR EACH ROW EXECUTE FUNCTION public.lock_availability_change();
CREATE TRIGGER lock_availability_windows BEFORE INSERT OR UPDATE OR DELETE ON public.resource_availability_windows
  FOR EACH ROW EXECUTE FUNCTION public.lock_availability_change();

CREATE OR REPLACE FUNCTION public.save_resource_availability(p_account uuid, p_resource uuid, p_enabled boolean, p_windows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE w jsonb; day_no integer; start_text text; end_text text; start_m integer; end_m integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_member(p_account, 'admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF p_enabled IS NULL OR jsonb_typeof(p_windows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid availability' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_windows) > 100 THEN RAISE EXCEPTION 'too many windows' USING ERRCODE = '22023'; END IF;
  PERFORM public.lock_agenda_resource(p_resource);
  IF NOT EXISTS (SELECT 1 FROM public.business_resources WHERE id = p_resource AND account_id = p_account) THEN RAISE EXCEPTION 'resource not found' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.resource_availability_settings(account_id, resource_id, enabled) VALUES (p_account, p_resource, p_enabled)
    ON CONFLICT (account_id, resource_id) DO UPDATE SET enabled = EXCLUDED.enabled;
  DELETE FROM public.resource_availability_windows WHERE account_id = p_account AND resource_id = p_resource;
  FOR w IN SELECT * FROM jsonb_array_elements(p_windows) LOOP
    IF jsonb_typeof(w) IS DISTINCT FROM 'object' OR coalesce(w->>'weekday','') !~ '^[0-6]$' THEN RAISE EXCEPTION 'invalid weekday' USING ERRCODE = '22023'; END IF;
    start_text := w->>'start'; end_text := w->>'end';
    IF coalesce(start_text,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR coalesce(end_text,'') !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' THEN RAISE EXCEPTION 'invalid time' USING ERRCODE = '22023'; END IF;
    day_no := (w->>'weekday')::integer;
    start_m := split_part(start_text, ':', 1)::integer * 60 + split_part(start_text, ':', 2)::integer;
    end_m := split_part(end_text, ':', 1)::integer * 60 + split_part(end_text, ':', 2)::integer;
    IF start_m >= end_m THEN RAISE EXCEPTION 'invalid interval' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.resource_availability_windows(account_id, resource_id, weekday, start_minute, end_minute) VALUES (p_account, p_resource, day_no, start_m, end_m);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.save_resource_availability(uuid,uuid,boolean,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_resource_availability(uuid,uuid,boolean,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_resource_appointment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE zone_name text; local_start timestamp; local_end timestamp; enabled_now boolean;
BEGIN
  IF NEW.resource_id IS NULL OR NEW.status NOT IN ('scheduled', 'completed') THEN RETURN NEW; END IF;
  PERFORM public.lock_agenda_resource(NEW.resource_id);
  IF EXISTS (SELECT 1 FROM public.resource_blocks b WHERE b.account_id = NEW.account_id AND b.resource_id = NEW.resource_id AND tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')) THEN
    RAISE EXCEPTION 'resource blocked' USING ERRCODE = '23P01';
  END IF;
  SELECT s.enabled INTO enabled_now FROM public.resource_availability_settings s WHERE s.account_id = NEW.account_id AND s.resource_id = NEW.resource_id;
  IF coalesce(enabled_now, false) THEN
    SELECT coalesce((SELECT timezone FROM public.account_business_settings WHERE account_id = NEW.account_id), 'America/Sao_Paulo') INTO zone_name;
    local_start := NEW.starts_at AT TIME ZONE zone_name;
    local_end := NEW.ends_at AT TIME ZONE zone_name;
    -- Reject intervals crossing an offset change. During a repeated hour,
    -- local endpoints alone cannot prove the whole interval is available.
    IF (local_start - (NEW.starts_at AT TIME ZONE 'UTC')) IS DISTINCT FROM (local_end - (NEW.ends_at AT TIME ZONE 'UTC'))
      OR local_end <= local_start
      OR NOT EXISTS (
      SELECT 1 FROM public.resource_availability_windows w WHERE w.account_id = NEW.account_id AND w.resource_id = NEW.resource_id
        AND w.weekday = extract(dow FROM local_start)::integer
        AND local_start::time >= make_time(w.start_minute / 60, w.start_minute % 60, 0)
        AND local_end <= local_start::date + (w.end_minute * interval '1 minute')
    ) THEN RAISE EXCEPTION 'outside resource availability' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_resource_appointment BEFORE INSERT OR UPDATE OF account_id, resource_id, starts_at, ends_at, status ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.validate_resource_appointment();

CREATE OR REPLACE FUNCTION public.validate_resource_block() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.lock_agenda_resource(NEW.resource_id);
  IF EXISTS (SELECT 1 FROM public.appointments a WHERE a.account_id = NEW.account_id AND a.resource_id = NEW.resource_id AND a.status IN ('scheduled', 'completed') AND tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')) THEN
    RAISE EXCEPTION 'appointment conflicts with block' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_resource_block BEFORE INSERT OR UPDATE OF account_id, resource_id, starts_at, ends_at ON public.resource_blocks
  FOR EACH ROW EXECUTE FUNCTION public.validate_resource_block();
