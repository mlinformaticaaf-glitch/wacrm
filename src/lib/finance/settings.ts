export interface FinanceSettings {
  incomeCategories: string[];
  expenseCategories: string[];
  paymentMethods: string[];
}

export const DEFAULT_FINANCE_SETTINGS: FinanceSettings = {
  incomeCategories: ['Vendas', 'Serviços', 'Outras receitas'],
  expenseCategories: ['Fornecedores', 'Folha de pagamento', 'Impostos', 'Outras despesas'],
  paymentMethods: ['Pix', 'Cartão', 'Dinheiro', 'Transferência bancária', 'Boleto'],
};

const SETTINGS_LIMITS = {
  incomeCategories: 50,
  expenseCategories: 50,
  paymentMethods: 30,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normalizeOptions(value: unknown, limit: number): string[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const options: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > 80) return null;
    const option = item.trim();
    const key = option.toLocaleLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    options.push(option);
  }
  return options;
}

export function validateFinanceSettings(value: unknown): FinanceSettings | null {
  if (!isRecord(value)) return null;
  const incomeCategories = normalizeOptions(value.incomeCategories, SETTINGS_LIMITS.incomeCategories);
  const expenseCategories = normalizeOptions(value.expenseCategories, SETTINGS_LIMITS.expenseCategories);
  const paymentMethods = normalizeOptions(value.paymentMethods, SETTINGS_LIMITS.paymentMethods);
  if (!incomeCategories || !expenseCategories || !paymentMethods) return null;
  return { incomeCategories, expenseCategories, paymentMethods };
}

export function readFinanceSettings(value: unknown): FinanceSettings {
  return validateFinanceSettings(value) ?? DEFAULT_FINANCE_SETTINGS;
}
