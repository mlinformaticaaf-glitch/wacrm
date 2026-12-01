UPDATE module_definitions
SET default_settings = '{
  "warrantyDays": 0,
  "warrantyTerms": "",
  "defaultChecklist": ["Registrar fotos", "Registrar acessórios", "Testar equipamento", "Emitir termo de entrega"],
  "statusLabels": {}
}'::jsonb
WHERE module_key = 'service_orders';

UPDATE workspace_modules wm
SET settings = d.default_settings || wm.settings
FROM module_definitions d
WHERE d.module_key = 'service_orders'
  AND wm.module_key = d.module_key;

ALTER TABLE service_orders
  ADD COLUMN warranty_days INTEGER NOT NULL DEFAULT 0
    CHECK (warranty_days BETWEEN 0 AND 3650),
  ADD COLUMN warranty_terms TEXT NOT NULL DEFAULT ''
    CHECK (char_length(warranty_terms) <= 2000),
  ADD COLUMN checklist JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(checklist) = 'array' AND jsonb_array_length(checklist) <= 50);
