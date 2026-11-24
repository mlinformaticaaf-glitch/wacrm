-- Run only against an empty isolated PostgreSQL test database.
\set ON_ERROR_STOP on
BEGIN;
CREATE TABLE accounts(id uuid PRIMARY KEY);
CREATE TABLE catalog_items(id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id), item_type text NOT NULL, name text NOT NULL, active boolean NOT NULL, currency text NOT NULL, price_minor bigint NOT NULL, duration_minutes integer, UNIQUE(account_id, id));
CREATE TABLE appointments(id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id));
\ir ../migrations/051_appointment_services.sql
INSERT INTO accounts VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
INSERT INTO catalog_items VALUES
  ('11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','service','Consulta',true,'BRL',2500,30),
  ('11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','product','Produto',true,'BRL',1000,NULL),
  ('22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','service','Outra empresa',true,'BRL',3000,45),
  ('11111111-aaaa-4aaa-8aaa-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','service','Inativo',false,'BRL',1000,15);
INSERT INTO appointments(id,account_id,service_id) VALUES ('11111111-aaaa-4aaa-8aaa-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
UPDATE catalog_items SET name='Atualizado',price_minor=5000,duration_minutes=60,active=false WHERE id='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
UPDATE appointments SET service_name_snapshot='forged',service_price_minor_snapshot=1 WHERE id='11111111-aaaa-4aaa-8aaa-dddddddddddd';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM appointments WHERE service_name_snapshot='Consulta' AND service_price_minor_snapshot=2500 AND service_duration_minutes_snapshot=30) THEN RAISE EXCEPTION 'snapshot changed'; END IF;
  BEGIN
    INSERT INTO appointments(id,account_id,service_id) VALUES ('11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    RAISE EXCEPTION 'cross-account service accepted';
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO appointments(id,account_id,service_id) VALUES ('11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb');
    RAISE EXCEPTION 'product accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO appointments(id,account_id,service_id) VALUES ('11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-cccccccccccc');
    RAISE EXCEPTION 'inactive service accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
UPDATE appointments SET service_id=NULL WHERE id='11111111-aaaa-4aaa-8aaa-dddddddddddd';
DO $$ BEGIN IF EXISTS (SELECT 1 FROM appointments WHERE service_name_snapshot IS NOT NULL OR service_price_minor_snapshot IS NOT NULL OR service_duration_minutes_snapshot IS NOT NULL) THEN RAISE EXCEPTION 'clearing service retained snapshots'; END IF; END $$;
ROLLBACK;
