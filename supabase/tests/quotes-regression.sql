-- Run only in a dedicated empty PostgreSQL 15+ test cluster/database:
-- psql -v ON_ERROR_STOP=1 -d <empty_test_database> -f supabase/tests/quotes-regression.sql
-- Creates fixture roles, schema and tables inside a transaction, then rolls back.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.accounts(id uuid PRIMARY KEY);
CREATE TABLE public.profiles(user_id uuid, account_id uuid, account_role text);
CREATE FUNCTION public.is_account_member(target_account_id uuid,min_role text DEFAULT 'viewer') RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id=auth.uid() AND account_id=target_account_id AND (min_role='viewer' OR account_role IN ('agent','admin','owner'))) $$;
CREATE TABLE public.contacts(id uuid PRIMARY KEY,account_id uuid REFERENCES accounts(id),name text,phone text,created_at timestamptz DEFAULT now());
CREATE TABLE public.conversations(id uuid PRIMARY KEY,account_id uuid REFERENCES accounts(id),contact_id uuid REFERENCES contacts(id) ON DELETE CASCADE,created_at timestamptz DEFAULT now(),unread_count integer DEFAULT 0,last_message_text text,last_message_at timestamptz,updated_at timestamptz DEFAULT now());
CREATE TABLE public.deals(id uuid PRIMARY KEY,account_id uuid REFERENCES accounts(id),contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL);
CREATE TABLE public.catalog_items(id uuid PRIMARY KEY,account_id uuid REFERENCES accounts(id),name text,item_type text,unit text,price_minor bigint,active boolean,currency text,UNIQUE(account_id,id));
CREATE TABLE public.contact_notes(contact_id uuid);
CREATE TABLE public.broadcast_recipients(contact_id uuid);
CREATE TABLE public.automation_logs(contact_id uuid);
CREATE TABLE public.automation_pending_executions(contact_id uuid);
CREATE TABLE public.contact_tags(contact_id uuid,tag_id uuid);
CREATE TABLE public.contact_custom_values(contact_id uuid,custom_field_id uuid);
CREATE TABLE public.flow_runs(contact_id uuid,conversation_id uuid,status text);
CREATE TABLE public.messages(conversation_id uuid,content_text text,created_at timestamptz DEFAULT now());
CREATE TABLE public.message_reactions(conversation_id uuid);
CREATE TABLE public.notifications(conversation_id uuid);
CREATE TABLE public.ai_usage_log(conversation_id uuid);
\ir ../migrations/022_contact_phone_dedup.sql
\ir ../migrations/036_conversation_contact_dedup.sql
\ir ../migrations/048_quotes.sql
\ir ../migrations/052_quote_duplicate.sql
-- Simulate pre-index duplicates to exercise the installed merge routines.
DROP INDEX public.idx_contacts_account_phone_normalized;
DROP INDEX public.idx_conversations_account_contact;
GRANT USAGE ON SCHEMA public,auth TO authenticated;
INSERT INTO accounts VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
INSERT INTO profiles VALUES ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','agent'),('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','agent'),('33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','viewer');
INSERT INTO contacts(id,account_id,name,phone,created_at) VALUES
 ('11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Survivor','123','2020-01-01'),
 ('11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Duplicate','123','2021-01-01'),
 ('22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Other','456','2020-01-01');
INSERT INTO conversations(id,account_id,contact_id,created_at) VALUES
 ('11111111-aaaa-4aaa-8aaa-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2020-01-01'),
 ('11111111-aaaa-4aaa-8aaa-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','2021-01-01');
INSERT INTO catalog_items VALUES ('11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Service','service','session',1999,true,'BRL'),('22222222-bbbb-4bbb-8bbb-cccccccccccc','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Other','product','unit',500,true,'BRL');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
SELECT public.save_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NULL,'11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','11111111-aaaa-4aaa-8aaa-dddddddddddd',NULL,NULL,NULL,'[{"catalog_item_id":"11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee","quantity":"1.250","discount_minor":"1"}]'::jsonb) AS quote_id \gset
SELECT set_config('test.original_quote', :'quote_id', true);
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM quotes WHERE total_minor=2498) THEN RAISE EXCEPTION 'incorrect total'; END IF; END $$;
DO $$ BEGIN PERFORM public.save_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NULL,'11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb',NULL,NULL,NULL,NULL,'[{"catalog_item_id":"22222222-bbbb-4bbb-8bbb-cccccccccccc","quantity":"1"}]'::jsonb); RAISE EXCEPTION 'cross-account item accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END $$;
DO $$ BEGIN PERFORM public.save_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NULL,'11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','11111111-aaaa-4aaa-8aaa-cccccccccccc',NULL,NULL,NULL,'[{"catalog_item_id":"11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee","quantity":"1"}]'::jsonb); RAISE EXCEPTION 'mismatched conversation accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END $$;
DO $$ BEGIN PERFORM public.save_quote('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NULL,'22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NULL,NULL,NULL,NULL,'[{"catalog_item_id":"22222222-bbbb-4bbb-8bbb-cccccccccccc","quantity":"1"}]'::jsonb); RAISE EXCEPTION 'cross-account write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ DECLARE q uuid; BEGIN SELECT id INTO q FROM quotes LIMIT 1; BEGIN PERFORM public.save_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',q,'11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb',NULL,NULL,NULL,NULL,'[{"catalog_item_id":"22222222-bbbb-4bbb-8bbb-cccccccccccc","quantity":"1"}]'::jsonb); RAISE EXCEPTION 'invalid edit accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END; IF NOT EXISTS (SELECT 1 FROM quote_items WHERE quote_id=q AND subtotal_minor=2498) THEN RAISE EXCEPTION 'invalid edit destroyed items'; END IF; END $$;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
DO $$ BEGIN PERFORM public.save_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NULL,'11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb',NULL,NULL,NULL,NULL,'[{"catalog_item_id":"11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee","quantity":"1"}]'::jsonb); RAISE EXCEPTION 'viewer write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN PERFORM public.duplicate_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_setting('test.original_quote')::uuid); RAISE EXCEPTION 'viewer duplicate accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM quotes) THEN RAISE EXCEPTION 'cross-account read accepted'; END IF; END $$;
DO $$ BEGIN IF public.duplicate_quote('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', current_setting('test.original_quote')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'cross-account duplicate accepted'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN INSERT INTO quotes(account_id,contact_id,created_by) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111'); RAISE EXCEPTION 'cross-account foreign key accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
UPDATE catalog_items SET name='Changed',price_minor=9999 WHERE id='11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee';
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM quote_items WHERE name='Service' AND unit_price_minor=1999 AND subtotal_minor=2498) THEN RAISE EXCEPTION 'snapshot changed'; END IF; END $$;
UPDATE catalog_items SET active=false WHERE id='11111111-aaaa-4aaa-8aaa-eeeeeeeeeeee';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
SELECT public.duplicate_quote('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_setting('test.original_quote')::uuid) AS duplicate_id \gset
SELECT set_config('test.duplicate_quote', :'duplicate_id', true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM quotes WHERE id=current_setting('test.duplicate_quote')::uuid AND status='draft' AND total_minor=2498 AND contact_name_snapshot='Duplicate') THEN RAISE EXCEPTION 'duplicate header mismatch'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quote_items WHERE quote_id=current_setting('test.duplicate_quote')::uuid AND name='Service' AND quantity=1.250 AND unit_price_minor=1999 AND discount_minor=1 AND subtotal_minor=2498) THEN RAISE EXCEPTION 'duplicate item snapshot mismatch'; END IF;
END $$;
RESET ROLE;
-- Parent changes must not silently invalidate an existing quote.
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
  BEGIN
    UPDATE conversations SET contact_id='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa' WHERE id='11111111-aaaa-4aaa-8aaa-dddddddddddd';
    RAISE EXCEPTION 'mismatched conversation update accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
INSERT INTO deals(id,account_id,contact_id,conversation_id) VALUES ('11111111-aaaa-4aaa-8aaa-ffffffffffff','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','11111111-aaaa-4aaa-8aaa-dddddddddddd');
UPDATE quotes SET deal_id='11111111-aaaa-4aaa-8aaa-ffffffffffff';
DO $$ BEGIN
  BEGIN
    UPDATE deals SET contact_id='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa' WHERE id='11111111-aaaa-4aaa-8aaa-ffffffffffff';
    RAISE EXCEPTION 'mismatched deal update accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
UPDATE quotes SET deal_id=NULL;
SET CONSTRAINTS ALL DEFERRED;
SELECT public.merge_duplicate_contacts();
SELECT public.merge_duplicate_conversations();
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM quotes WHERE contact_id='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND conversation_id='11111111-aaaa-4aaa-8aaa-cccccccccccc' AND contact_name_snapshot='Duplicate') THEN RAISE EXCEPTION 'merge lost quote link or snapshot'; END IF; END $$;
SET CONSTRAINTS ALL DEFERRED;
DELETE FROM contacts WHERE id='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM quotes WHERE contact_id IS NULL AND conversation_id IS NULL AND contact_name_snapshot='Duplicate' AND total_minor=2498) THEN RAISE EXCEPTION 'delete lost history'; END IF; END $$;
ROLLBACK;
