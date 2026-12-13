import type {
  Budget,
  BudgetRecommendation,
  CurrencyCode,
  SpendingAnomaly,
  SpendingPattern,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '../types/finance';

export interface CategorizeInput {
  id?: string;
  merchant: string;
  description?: string;
  amount: number;
  type: TransactionType;
  date?: string;
}

export interface CategorizeResult {
  id: string;
  normalizedMerchant: string;
  category: TransactionCategory;
  isRecurring: boolean;
  confidence: number;
  reason: string;
}

export interface ParsedReceiptTransaction {
  merchant: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  date: string;
  isRecurring: boolean;
  aiCategorized: boolean;
  aiConfidence: number;
  aiReason: string;
}

export interface AnalysisQuantitativeMetrics {
  totalExpenses: number;
  effectiveIncome: number;
  netCashflow: number;
  savingsRatePct: number;
  dailyBurnRate: number;
  monthlyRunRate: number;
  annualizedSpend: number;
  meanExpense: number;
  medianExpense: number;
  stdDevExpense: number;
  p90Expense: number;
  outlierCount: number;
  recurringSharePct: number;
  personCount: number;
}

export interface AnalysisResponse {
  summary: string;
  savingsPotential: number;
  patterns: SpendingPattern[];
  anomalies: SpendingAnomaly[];
  recommendations: BudgetRecommendation[];
  transactionCount: number;
  metrics?: AnalysisQuantitativeMetrics;
}

export interface CalculationStep {
  label: string;
  formula: string;
  result: string;
}

export interface CalculationTable {
  columns: string[];
  rows: string[][];
}

export interface AiCalculationResponse {
  headlineLabel: string;
  headlineValue: string;
  answer: string;
  steps: CalculationStep[];
  table: CalculationTable | null;
  toolCallsExecuted: number;
  rowsEvaluated: number;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export async function categorizeTransactionsAI(
  transactions: CategorizeInput[]
): Promise<CategorizeResult[]> {
  const data = await postJson<{ results: CategorizeResult[] }>('/api/ai/categorize', {
    transactions,
  });
  return data.results || [];
}

export async function parseStatementAI(
  rawText: string,
  defaultDate: string
): Promise<ParsedReceiptTransaction[]> {
  const data = await postJson<{ transactions: ParsedReceiptTransaction[] }>(
    '/api/ai/parse-receipt',
    { rawText, defaultDate }
  );
  return data.transactions || [];
}

export async function analyzeSpendingAI(params: {
  transactions: Transaction[];
  budgets: Budget[];
  monthlyIncome: number;
  currency: CurrencyCode;
}): Promise<AnalysisResponse> {
  return postJson<AnalysisResponse>('/api/ai/analyze', {
    transactions: params.transactions.map((t) => ({
      merchant: t.merchant,
      description: t.description,
      amount: t.amount,
      type: t.type,
      category: t.category,
      date: t.date,
      isRecurring: t.isRecurring,
    })),
    budgets: params.budgets.map((b) => ({
      category: b.category,
      monthlyLimit: b.monthlyLimit,
    })),
    monthlyIncome: params.monthlyIncome,
    currency: params.currency,
  });
}

export async function calculateWithAI(params: {
  question: string;
  transactions: Transaction[];
  budgets: Budget[];
  monthlyIncome: number;
  currency: CurrencyCode;
  history?: Array<{ question: string; answer: string }>;
}): Promise<AiCalculationResponse> {
  return postJson<AiCalculationResponse>('/api/ai/calculate', {
    question: params.question,
    transactions: params.transactions.map((t) => ({
      merchant: t.merchant,
      description: t.description,
      amount: t.amount,
      type: t.type,
      category: t.category,
      date: t.date,
      isRecurring: t.isRecurring,
    })),
    budgets: params.budgets.map((b) => ({
      category: b.category,
      monthlyLimit: b.monthlyLimit,
    })),
    monthlyIncome: params.monthlyIncome,
    currency: params.currency,
    history: params.history,
  });
}
