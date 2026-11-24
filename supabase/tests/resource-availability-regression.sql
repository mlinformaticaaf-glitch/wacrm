-- Run only against an empty isolated PostgreSQL 15+ database.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE accounts(id uuid PRIMARY KEY);
CREATE TABLE profiles(user_id uuid, account_id uuid, account_role text);
CREATE FUNCTION is_account_member(target uuid, min_role text DEFAULT 'viewer') RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id=auth.uid() AND p.account_id=target AND (min_role='viewer' OR p.account_role IN ('admin','owner')))
$$;
CREATE TABLE account_business_settings(account_id uuid PRIMARY KEY REFERENCES accounts(id), timezone text NOT NULL);
CREATE TABLE appointments(id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id), starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, status text NOT NULL);
\ir ../migrations/049_agenda_resources.sql
\ir ../migrations/050_resource_availability.sql
INSERT INTO accounts VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
INSERT INTO profiles VALUES ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','admin'), ('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','admin'), ('33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','viewer');
INSERT INTO account_business_settings VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','America/Sao_Paulo');
INSERT INTO business_resources(id,account_id,name) VALUES ('11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Profissional');
GRANT USAGE ON SCHEMA public, auth TO authenticated;
GRANT SELECT ON business_resources, resource_availability_settings, resource_availability_windows, resource_blocks TO authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
SELECT save_resource_availability('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'[{"weekday":1,"start":"09:00","end":"17:00"}]');
INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 12:00+00','2030-01-07 13:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
DO $$ BEGIN
  BEGIN
    INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 11:00+00','2030-01-07 12:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'outside availability accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'outside resource availability' THEN RAISE; END IF; END;
  BEGIN
    INSERT INTO resource_blocks(account_id,resource_id,starts_at,ends_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 12:30+00','2030-01-07 13:30+00');
    RAISE EXCEPTION 'block over appointment accepted';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
END $$;
INSERT INTO resource_blocks(account_id,resource_id,starts_at,ends_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 15:00+00','2030-01-07 16:00+00');
DO $$ BEGIN
  BEGIN
    INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 15:30+00','2030-01-07 16:30+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'appointment over block accepted';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
END $$;
-- Same time on an adjacent boundary is permitted.
INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-07 16:00+00','2030-01-07 17:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
DO $$ BEGIN
  BEGIN PERFORM save_resource_availability('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false,'[]'); RAISE EXCEPTION 'viewer write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
SET ROLE authenticated;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM resource_availability_windows) OR EXISTS (SELECT 1 FROM resource_blocks) THEN RAISE EXCEPTION 'cross-account read'; END IF; END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
SELECT save_resource_availability('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'[{"weekday":0,"start":"00:00","end":"03:00"}]');
UPDATE account_business_settings SET timezone='America/New_York' WHERE account_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
DO $$ BEGIN
  BEGIN
    INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-ffffffffffff','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-11-03 05:30+00','2030-11-03 06:15+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'DST ambiguity accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'outside resource availability' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
