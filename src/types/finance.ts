export const TRANSACTION_CATEGORIES = [
  'Housing',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Healthcare',
  'Entertainment',
  'Shopping',
  'Subscriptions',
  'Travel',
  'Education',
  'Income',
  'Savings',
  'Other',
] as const;

export type TransactionCategory = (typeof TRANSACTION_CATEGORIES)[number];

export const EXPENSE_CATEGORIES = TRANSACTION_CATEGORIES.filter(
  (c): c is Exclude<TransactionCategory, 'Income'> => c !== 'Income'
);

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const POPULAR_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'INR',
  'JPY',
  'CAD',
  'AUD',
  'CHF',
  'CNY',
  'SGD',
  'AED',
  'BRL',
  'MXN',
  'KRW',
  'ZAR',
] as const;

const FALLBACK_WORLD_CURRENCIES = [
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
  'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
  'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD',
  'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'INR',
  'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS', 'KHR', 'KMF',
  'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL',
  'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR',
  'MVR', 'MWK', 'MXN', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR',
  'NZD', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR', 'PLN', 'PYG', 'QAR',
  'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR', 'SDG', 'SEK', 'SGD',
  'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SYP', 'SZL', 'THB', 'TJS',
  'TMT', 'TND', 'TOP', 'TRY', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX', 'USD',
  'UYU', 'UZS', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XOF', 'XPF',
  'YER', 'ZAR', 'ZMW', 'ZWL',
] as const;

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  popular: boolean;
}

function getSupportedIsoCurrencies(): string[] {
  try {
    const intlWithSupported = Intl as typeof Intl & {
      supportedValuesOf?: (key: string) => string[];
    };
    if (typeof intlWithSupported.supportedValuesOf === 'function') {
      const list = intlWithSupported
        .supportedValuesOf('currency')
        .filter((c) => /^[A-Z]{3}$/.test(c));
      if (list.length > 50) return list;
    }
  } catch {
    // Fallback below
  }
  return [...FALLBACK_WORLD_CURRENCIES];
}

function resolveCurrencySymbol(code: string): string {
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    const sym = parts.find((p) => p.type === 'currency')?.value;
    return sym || code;
  } catch {
    return code;
  }
}

let cachedCurrencyOptions: CurrencyOption[] | null = null;

export function getAllCurrencyOptions(): CurrencyOption[] {
  if (cachedCurrencyOptions) return cachedCurrencyOptions;

  const popularSet = new Set<string>(POPULAR_CURRENCIES);
  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });
  } catch {
    displayNames = null;
  }

  const codes = getSupportedIsoCurrencies();
  const options: CurrencyOption[] = codes.map((code) => ({
    code,
    name: displayNames?.of(code) || code,
    symbol: resolveCurrencySymbol(code),
    popular: popularSet.has(code),
  }));

  options.sort((a, b) => a.code.localeCompare(b.code));
  cachedCurrencyOptions = options;
  return options;
}

export function isValidCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

export type CurrencyCode = string;

export type TransactionType = 'expense' | 'income';

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  monthlyIncome: number;
  currency: CurrencyCode;
  seededSampleData: boolean;
}

export const ALL_DATASETS_ID = 'all';
export const MANUAL_DATASET_ID = 'manual';
export const MANUAL_DATASET_NAME = 'Manual Entries';

export interface DatasetSummary {
  id: string;
  name: string;
  count: number;
  totalExpenses: number;
  totalIncome: number;
}

export interface Transaction {
  id: string;
  userId: string;
  merchant: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  date: string; // YYYY-MM-DD
  isRecurring: boolean;
  aiCategorized: boolean;
  aiConfidence: number;
  aiReason: string;
  datasetId: string;
  datasetName: string;
}

export interface Budget {
  id: string;
  userId: string;
  category: ExpenseCategory;
  monthlyLimit: number;
  source: 'manual' | 'ai_recommended';
}

export interface SpendingPattern {
  title: string;
  category: string;
  detail: string;
  metric: string;
}

export interface SpendingAnomaly {
  title: string;
  severity: 'high' | 'medium' | 'low';
  detail: string;
}

export interface BudgetRecommendation {
  category: ExpenseCategory;
  currentSpend: number;
  recommendedBudget: number;
  monthlySavings: number;
  priority: 'high' | 'medium' | 'low';
  actionStep: string;
}

export interface SpendingInsight {
  id: string;
  userId: string;
  summary: string;
  savingsPotential: number;
  patterns: SpendingPattern[];
  anomalies: SpendingAnomaly[];
  recommendations: BudgetRecommendation[];
  transactionCount: number;
  createdAtIso: string;
}

export type ActiveTab = 'overview' | 'transactions' | 'budgets' | 'insights';

export const CATEGORY_COLORS: Record<TransactionCategory, string> = {
  Housing: '#0F766E',
  Groceries: '#15803D',
  Dining: '#D97706',
  Transport: '#2563EB',
  Utilities: '#475569',
  Healthcare: '#DC2626',
  Entertainment: '#7C3AED',
  Shopping: '#DB2777',
  Subscriptions: '#0284C7',
  Travel: '#0891B2',
  Education: '#4F46E5',
  Income: '#059669',
  Savings: '#0D9488',
  Other: '#64748B',
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const safeCode = isValidCurrencyCode(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return `${safeCode} ${amount.toFixed(2)}`;
  }
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const safeCode = isValidCurrencyCode(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      currencyDisplay: 'narrowSymbol',
      notation: Math.abs(amount) >= 10000 ? 'compact' : 'standard',
      maximumFractionDigits: Math.abs(amount) >= 1000 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${safeCode} ${amount.toFixed(0)}`;
  }
}

export const BLUEPRINT_LIMITS = {
  MERCHANT_MAX: 100,
  DESCRIPTION_MAX: 240,
  AI_REASON_MAX: 200,
  DISPLAY_NAME_MAX: 80,
  DATASET_NAME_MAX: 100,
  SUMMARY_MAX: 600,
  AMOUNT_MAX: 10000000,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  CURRENCY_PATTERN: /^[A-Z]{3}$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;
