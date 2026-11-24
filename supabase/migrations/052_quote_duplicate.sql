-- Duplicate the saved snapshot atomically; catalog prices and status are not
-- re-read, so inactive or subsequently edited items keep their original value.
CREATE OR REPLACE FUNCTION public.duplicate_quote(p_account uuid, p_quote uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_source public.quotes%ROWTYPE;
  v_duplicate uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_account_member(p_account, 'agent') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Serialize with a draft edit so header and item snapshots stay consistent.
  SELECT * INTO v_source FROM public.quotes
    WHERE account_id = p_account AND id = p_quote FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.quotes (
    account_id, contact_id, conversation_id, deal_id, created_by,
    contact_name_snapshot, contact_phone_snapshot, status, notes,
    valid_until, total_minor
  ) VALUES (
    p_account, v_source.contact_id, v_source.conversation_id, v_source.deal_id,
    auth.uid(), v_source.contact_name_snapshot, v_source.contact_phone_snapshot,
    'draft', v_source.notes, v_source.valid_until, v_source.total_minor
  ) RETURNING id INTO v_duplicate;

  INSERT INTO public.quote_items (
    account_id, quote_id, catalog_item_id, name, item_type, unit,
    quantity, unit_price_minor, discount_minor, subtotal_minor
  )
  SELECT account_id, v_duplicate, catalog_item_id, name, item_type, unit,
         quantity, unit_price_minor, discount_minor, subtotal_minor
    FROM public.quote_items
    WHERE account_id = p_account AND quote_id = p_quote;

  RETURN v_duplicate;
END;
$$;

REVOKE ALL ON FUNCTION public.duplicate_quote(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_quote(uuid, uuid) TO authenticated;
