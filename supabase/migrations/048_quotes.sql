-- Quotes keep item snapshots; catalog edits never rewrite an existing quote.
CREATE UNIQUE INDEX IF NOT EXISTS contacts_account_id_id_quotes_idx ON public.contacts(account_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS conversations_account_id_id_quotes_idx ON public.conversations(account_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS deals_account_id_id_quotes_idx ON public.deals(account_id,id);
CREATE TABLE public.quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id uuid,
  conversation_id uuid,
  deal_id uuid,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_name_snapshot text,
  contact_phone_snapshot text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','approved','rejected','expired','cancelled')),
  notes text CHECK (char_length(notes) <= 4000),
  valid_until date,
  total_minor bigint NOT NULL DEFAULT 0 CHECK (total_minor BETWEEN 0 AND 9000000000000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id,id),
  FOREIGN KEY (account_id,contact_id) REFERENCES public.contacts(account_id,id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (account_id,conversation_id) REFERENCES public.conversations(account_id,id) ON DELETE SET NULL (conversation_id),
  FOREIGN KEY (account_id,deal_id) REFERENCES public.deals(account_id,id) ON DELETE SET NULL (deal_id)
);
CREATE TABLE public.quote_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  quote_id uuid NOT NULL,
  catalog_item_id uuid,
  name text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('product','service')),
  unit text NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  subtotal_minor bigint NOT NULL CHECK (subtotal_minor >= 0),
  FOREIGN KEY (account_id,quote_id) REFERENCES public.quotes(account_id,id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,catalog_item_id) REFERENCES public.catalog_items(account_id,id) ON DELETE RESTRICT
);
CREATE INDEX quotes_account_contact_idx ON public.quotes(account_id,contact_id,created_at DESC);
CREATE INDEX quotes_account_conversation_idx ON public.quotes(account_id,conversation_id,created_at DESC);
CREATE INDEX quote_items_quote_idx ON public.quote_items(account_id,quote_id);
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY quotes_read ON public.quotes FOR SELECT TO authenticated USING (public.is_account_member(account_id));
CREATE POLICY quote_items_read ON public.quote_items FOR SELECT TO authenticated USING (public.is_account_member(account_id));
REVOKE ALL ON public.quotes, public.quote_items FROM anon;
GRANT SELECT ON public.quotes, public.quote_items TO authenticated;
-- Deferred validation allows existing deduplication routines to repoint
-- contact, conversation and deal references within the same transaction.
CREATE OR REPLACE FUNCTION public.check_quote_relationships() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE q public.quotes%ROWTYPE;
BEGIN
  FOR q IN
    SELECT * FROM public.quotes
    WHERE (TG_TABLE_NAME = 'quotes' AND id = NEW.id)
       OR (TG_TABLE_NAME = 'conversations' AND conversation_id = NEW.id)
       OR (TG_TABLE_NAME = 'deals' AND deal_id = NEW.id)
  LOOP
    -- SHARE locks serialize validation with concurrent parent reassignment.
    -- A foreign key's KEY SHARE lock alone permits non-key contact changes.
    IF q.conversation_id IS NOT NULL THEN
      PERFORM 1 FROM public.conversations c
        WHERE c.id=q.conversation_id AND c.account_id=q.account_id AND c.contact_id=q.contact_id
        FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'quote conversation mismatch' USING ERRCODE='23514'; END IF;
    END IF;
    IF q.deal_id IS NOT NULL THEN
      PERFORM 1 FROM public.deals d
        WHERE d.id=q.deal_id AND d.account_id=q.account_id
          AND (d.contact_id IS NULL OR d.contact_id=q.contact_id)
          AND (d.conversation_id IS NULL OR d.conversation_id=q.conversation_id)
        FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'quote deal mismatch' USING ERRCODE='23514'; END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quote_relationships_check AFTER INSERT OR UPDATE ON public.quotes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_quote_relationships();
-- Parent updates can otherwise invalidate an existing quote without touching it.
-- Check the final transaction state so deduplication can repoint both sides.
CREATE OR REPLACE FUNCTION public.check_quote_parent_relationships() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM quotes q
    WHERE ((TG_TABLE_NAME = 'conversations' AND q.conversation_id = NEW.id)
        OR (TG_TABLE_NAME = 'deals' AND q.deal_id = NEW.id))
      AND (
        (q.conversation_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM conversations c WHERE c.id = q.conversation_id
            AND c.account_id = q.account_id AND c.contact_id = q.contact_id))
        OR (q.deal_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM deals d WHERE d.id = q.deal_id AND d.account_id = q.account_id
            AND (d.contact_id IS NULL OR d.contact_id = q.contact_id)
            AND (d.conversation_id IS NULL OR d.conversation_id = q.conversation_id)))
      )
  ) THEN RAISE EXCEPTION 'quote parent relationship mismatch' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quote_conversation_parent_check AFTER UPDATE ON public.conversations
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.contact_id IS DISTINCT FROM NEW.contact_id OR OLD.account_id IS DISTINCT FROM NEW.account_id)
  EXECUTE FUNCTION public.check_quote_parent_relationships();
CREATE CONSTRAINT TRIGGER quote_deal_parent_check AFTER UPDATE ON public.deals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.contact_id IS DISTINCT FROM NEW.contact_id OR OLD.conversation_id IS DISTINCT FROM NEW.conversation_id OR OLD.account_id IS DISTINCT FROM NEW.account_id)
  EXECUTE FUNCTION public.check_quote_parent_relationships();
CREATE CONSTRAINT TRIGGER quote_conversation_relationships_check AFTER UPDATE ON public.conversations
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.contact_id IS DISTINCT FROM NEW.contact_id OR OLD.account_id IS DISTINCT FROM NEW.account_id)
  EXECUTE FUNCTION public.check_quote_relationships();
CREATE CONSTRAINT TRIGGER quote_deal_relationships_check AFTER UPDATE ON public.deals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.contact_id IS DISTINCT FROM NEW.contact_id OR OLD.conversation_id IS DISTINCT FROM NEW.conversation_id OR OLD.account_id IS DISTINCT FROM NEW.account_id)
  EXECUTE FUNCTION public.check_quote_relationships();
-- All mutations go through the checked, transactional functions below.
REVOKE INSERT, UPDATE, DELETE ON public.quotes, public.quote_items FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_quote(p_account uuid, p_quote uuid, p_contact uuid, p_conversation uuid, p_deal uuid, p_notes text, p_valid_until date, p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid; v_item jsonb; v_catalog public.catalog_items%ROWTYPE;
  v_qty numeric; v_price numeric; v_discount numeric; v_line numeric; v_total numeric := 0;
  v_contact_name text; v_contact_phone text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_member(p_account, 'agent') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT name,phone INTO v_contact_name,v_contact_phone FROM contacts WHERE id=p_contact AND account_id=p_account;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid contact' USING ERRCODE='22023'; END IF;
  IF p_conversation IS NOT NULL AND NOT EXISTS (SELECT 1 FROM conversations WHERE id=p_conversation AND account_id=p_account AND contact_id=p_contact) THEN RAISE EXCEPTION 'invalid conversation' USING ERRCODE='22023'; END IF;
  IF p_deal IS NOT NULL AND NOT EXISTS (SELECT 1 FROM deals WHERE id=p_deal AND account_id=p_account AND contact_id=p_contact AND (conversation_id IS NULL OR conversation_id=p_conversation)) THEN RAISE EXCEPTION 'invalid deal' USING ERRCODE='22023'; END IF;
  IF length(p_notes)>4000 OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid quote' USING ERRCODE='22023'; END IF;
  IF p_quote IS NULL THEN
    INSERT INTO quotes(account_id,contact_id,conversation_id,deal_id,notes,valid_until,created_by,contact_name_snapshot,contact_phone_snapshot) VALUES(p_account,p_contact,p_conversation,p_deal,p_notes,p_valid_until,auth.uid(),v_contact_name,v_contact_phone) RETURNING id INTO v_id;
  ELSE
    UPDATE quotes SET contact_id=p_contact,conversation_id=p_conversation,deal_id=p_deal,notes=p_notes,valid_until=p_valid_until,contact_name_snapshot=v_contact_name,contact_phone_snapshot=v_contact_phone,updated_at=now() WHERE id=p_quote AND account_id=p_account AND status='draft' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'quote not found or not draft' USING ERRCODE='22023'; END IF;
    DELETE FROM quote_items WHERE account_id=p_account AND quote_id=v_id;
  END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) <> 'object' OR COALESCE(v_item->>'catalog_item_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR COALESCE(v_item->>'quantity','') !~ '^([0-9]{1,9})(\.[0-9]{1,3})?$' OR (v_item ? 'unit_price_minor' AND COALESCE(v_item->>'unit_price_minor','') !~ '^[0-9]{1,13}$') OR (v_item ? 'discount_minor' AND COALESCE(v_item->>'discount_minor','') !~ '^[0-9]{1,16}$') THEN RAISE EXCEPTION 'invalid item' USING ERRCODE='22023'; END IF;
    SELECT * INTO v_catalog FROM catalog_items WHERE id=(v_item->>'catalog_item_id')::uuid AND account_id=p_account AND active AND currency='BRL';
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid catalog item' USING ERRCODE='22023'; END IF;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := COALESCE((v_item->>'unit_price_minor')::numeric,v_catalog.price_minor);
    v_discount := COALESCE((v_item->>'discount_minor')::numeric,0);
    v_line := round(v_qty * v_price) - v_discount;
    IF v_qty <= 0 OR v_line < 0 OR v_line > 9000000000000000 THEN RAISE EXCEPTION 'invalid amount' USING ERRCODE='22023'; END IF;
    v_total := v_total + v_line;
    IF v_total > 9000000000000000 THEN RAISE EXCEPTION 'total too large' USING ERRCODE='22023'; END IF;
    INSERT INTO quote_items(account_id,quote_id,catalog_item_id,name,item_type,unit,quantity,unit_price_minor,discount_minor,subtotal_minor) VALUES(p_account,v_id,v_catalog.id,v_catalog.name,v_catalog.item_type,v_catalog.unit,v_qty,v_price::bigint,v_discount::bigint,v_line::bigint);
  END LOOP;
  UPDATE quotes SET total_minor=v_total::bigint WHERE id=v_id AND account_id=p_account;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.save_quote(uuid,uuid,uuid,uuid,uuid,text,date,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quote(uuid,uuid,uuid,uuid,uuid,text,date,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_quote_status(p_account uuid,p_quote uuid,p_status text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_member(p_account,'agent') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  UPDATE quotes SET status=p_status,updated_at=now() WHERE id=p_quote AND account_id=p_account AND ((status='draft' AND p_status IN ('sent','cancelled')) OR (status='sent' AND p_status IN ('approved','rejected','expired','cancelled')));
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.set_quote_status(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_quote_status(uuid,uuid,text) TO authenticated;

-- Extend, rather than replace by hand, the installed merge functions. Abort if
-- their known anchors have changed, so a different deployment is not silently altered.
DO $$
DECLARE d text; anchor text;
BEGIN
  d := pg_get_functiondef('public.merge_duplicate_contacts()'::regprocedure);
  anchor := 'UPDATE conversations                 SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);';
  IF position(anchor IN d)=0 THEN RAISE EXCEPTION 'contact merge function differs; review migration'; END IF;
  d := replace(d,anchor,anchor || E'\n    UPDATE quotes SET contact_id = v_survivor WHERE account_id = v_group.account_id AND contact_id = ANY(v_losers);');
  EXECUTE d;
  d := pg_get_functiondef('public.merge_duplicate_conversations()'::regprocedure);
  anchor := 'UPDATE messages          SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);';
  IF position(anchor IN d)=0 THEN RAISE EXCEPTION 'conversation merge function differs; review migration'; END IF;
  d := replace(d,anchor,anchor || E'\n    UPDATE quotes SET conversation_id = v_survivor WHERE account_id = v_group.account_id AND conversation_id = ANY(v_losers);');
  EXECUTE d;
END $$;
