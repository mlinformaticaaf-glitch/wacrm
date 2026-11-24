UPDATE module_definitions
SET default_settings = '{
  "incomeCategories": ["Vendas", "Serviços", "Outras receitas"],
  "expenseCategories": ["Fornecedores", "Folha de pagamento", "Impostos", "Outras despesas"],
  "paymentMethods": ["Pix", "Cartão", "Dinheiro", "Transferência bancária", "Boleto"]
}'::jsonb
WHERE module_key = 'finance';

UPDATE workspace_modules wm
SET settings = d.default_settings || wm.settings
FROM module_definitions d
WHERE d.module_key = 'finance'
  AND wm.module_key = d.module_key
  AND wm.settings = '{}'::jsonb;
