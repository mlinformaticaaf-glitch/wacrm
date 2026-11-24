-- Run only on an empty dedicated PostgreSQL 15+ test database.
\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE accounts(id uuid PRIMARY KEY);
CREATE FUNCTION is_account_member(uuid,text DEFAULT 'viewer') RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE appointments(id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id), starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, status text NOT NULL);
\ir ../migrations/049_agenda_resources.sql
INSERT INTO accounts VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
INSERT INTO business_resources(id,account_id,name) VALUES ('11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Profissional');
INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-01 09:00+00','2030-01-01 10:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
DO $$ BEGIN
  BEGIN
    INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-01 09:30+00','2030-01-01 10:30+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'overlap accepted';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  BEGIN
    INSERT INTO appointments VALUES ('22222222-bbbb-4bbb-8bbb-cccccccccccc','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','2030-01-01 10:00+00','2030-01-01 11:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'cross-account resource accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2030-01-01 10:00+00','2030-01-01 11:00+00','scheduled','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
ROLLBACK;
