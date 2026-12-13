import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  Type,
  ThinkingLevel,
  type FunctionDeclaration,
  type Content,
} from '@google/genai';
import {
  computeCompoundSavings,
  computeFullLedgerMetrics,
  computeLoanEmi,
  evaluateMathExpression,
  groupTransactionsCalc,
  queryTransactionsCalc,
  round2,
  type BudgetRow,
  type LedgerRow,
} from './server/financeMath.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_CATEGORIES = [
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

const EXPENSE_CATEGORIES = VALID_CATEGORIES.filter((c) => c !== 'Income');

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Gemini API key is not configured. Please check your Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('UNAVAILABLE') || msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatApiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Unable to authenticate with the AI service. Please verify your Gemini API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI analysis rate limit reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
    };
  }
  if (raw.includes('Gemini API key is not configured')) {
    return { status: 503, message: raw };
  }
  return {
    status: 500,
    message: raw || 'AI analysis failed unexpectedly. Please try again.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // 1. ML Transaction Categorization (single or batch)
  app.post('/api/ai/categorize', async (req, res) => {
    try {
      const { transactions } = req.body as {
        transactions?: Array<{
          id?: string;
          merchant: string;
          description?: string;
          amount: number;
          type?: string;
          date?: string;
        }>;
      };

      if (!Array.isArray(transactions) || transactions.length === 0 || transactions.length > 50) {
        res.status(400).json({ error: 'Provide between 1 and 50 transactions to categorize.' });
        return;
      }

      const sanitized = transactions.map((t, idx) => ({
        index: idx,
        id: typeof t.id === 'string' ? t.id.slice(0, 128) : String(idx),
        merchant: String(t.merchant || '').trim().slice(0, 100),
        description: String(t.description || '').trim().slice(0, 240),
        amount: Number(t.amount) || 0,
        type: t.type === 'income' ? 'income' : 'expense',
        date: typeof t.date === 'string' ? t.date.slice(0, 10) : '',
      }));

      if (sanitized.some((t) => !t.merchant)) {
        res.status(400).json({ error: 'Each transaction must include a merchant name.' });
        return;
      }

      const ai = getAiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Classify each personal finance transaction below into the single most accurate category from this exact list: ${VALID_CATEGORIES.join(', ')}.
Also detect whether the charge is likely a recurring bill/subscription (isRecurring), provide a confidence score between 0.50 and 0.99, a clean normalized merchant name, and a short human-readable rationale (under 140 characters).

Transactions:
${JSON.stringify(sanitized)}`,
          config: {
            systemInstruction:
              'You are a precision personal finance ML categorization model. Always pick one exact category from the allowed enum. Keep normalizedMerchant identical to the provided name/merchant — never invent or replace a person name. Use "Income" only for salary, freelance payouts, dividends, or refunds marked as income.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                results: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      normalizedMerchant: { type: Type.STRING },
                      category: { type: Type.STRING },
                      isRecurring: { type: Type.BOOLEAN },
                      confidence: { type: Type.NUMBER },
                      reason: { type: Type.STRING },
                    },
                    required: ['id', 'normalizedMerchant', 'category', 'isRecurring', 'confidence', 'reason'],
                  },
                },
              },
              required: ['results'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"results":[]}').trim()) as {
        results: Array<{
          id: string;
          normalizedMerchant: string;
          category: string;
          isRecurring: boolean;
          confidence: number;
          reason: string;
        }>;
      };

      const validSet = new Set<string>(VALID_CATEGORIES);
      const cleaned = (parsed.results || []).map((item) => ({
        id: String(item.id || ''),
        normalizedMerchant: String(item.normalizedMerchant || '').slice(0, 100),
        category: validSet.has(item.category) ? item.category : 'Other',
        isRecurring: Boolean(item.isRecurring),
        confidence: Math.min(1, Math.max(0, Number(item.confidence) || 0.85)),
        reason: String(item.reason || 'Classified by spending pattern model.').slice(0, 190),
      }));

      res.json({ results: cleaned });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  // 2. ML Natural Language / Bank CSV / Receipt Text Parser & Categorizer
  app.post('/api/ai/parse-receipt', async (req, res) => {
    try {
      const { rawText, defaultDate } = req.body as {
        rawText?: string;
        defaultDate?: string;
      };

      const text = String(rawText || '').trim();
      if (!text || text.length > 8000) {
        res.status(400).json({ error: 'Paste between 1 and 8,000 characters of statement, CSV, or expense notes.' });
        return;
      }

      const today = typeof defaultDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(defaultDate)
        ? defaultDate
        : new Date().toISOString().slice(0, 10);

      const ai = getAiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Extract up to 25 personal finance transactions from the raw text below (which may be CSV bank exports, receipt lines, or natural-language notes).
Today's reference date is ${today}. If a date is missing or relative (like "yesterday"), resolve it to YYYY-MM-DD based on ${today}.
Assign each transaction a category from this exact list: ${VALID_CATEGORIES.join(', ')}.

Raw input:
"""
${text}
"""`,
          config: {
            systemInstruction:
              'You are an accurate financial statement parser and ML expense classifier. ONLY extract entries that explicitly contain a real person name or merchant name and a positive numeric amount in the raw input. NEVER invent, fabricate, or add placeholder names or transactions not present in the input.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transactions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      merchant: { type: Type.STRING },
                      description: { type: Type.STRING },
                      amount: { type: Type.NUMBER },
                      type: { type: Type.STRING },
                      category: { type: Type.STRING },
                      date: { type: Type.STRING },
                      isRecurring: { type: Type.BOOLEAN },
                      confidence: { type: Type.NUMBER },
                      reason: { type: Type.STRING },
                    },
                    required: [
                      'merchant',
                      'description',
                      'amount',
                      'type',
                      'category',
                      'date',
                      'isRecurring',
                      'confidence',
                      'reason',
                    ],
                  },
                },
              },
              required: ['transactions'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"transactions":[]}').trim()) as {
        transactions: Array<{
          merchant: string;
          description: string;
          amount: number;
          type: string;
          category: string;
          date: string;
          isRecurring: boolean;
          confidence: number;
          reason: string;
        }>;
      };

      const validSet = new Set<string>(VALID_CATEGORIES);
      const cleaned = (parsed.transactions || [])
        .filter((t) => Number(t.amount) > 0 && String(t.merchant || '').trim().length > 0)
        .slice(0, 25)
        .map((t) => ({
          merchant: String(t.merchant).trim().slice(0, 100),
          description: String(t.description || '').trim().slice(0, 240),
          amount: Math.min(10000000, Math.round(Math.abs(Number(t.amount)) * 100) / 100),
          type: t.type === 'income' ? ('income' as const) : ('expense' as const),
          category: validSet.has(t.category) ? t.category : 'Other',
          date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(t.date || '')) ? String(t.date) : today,
          isRecurring: Boolean(t.isRecurring),
          aiCategorized: true,
          aiConfidence: Math.min(1, Math.max(0, Number(t.confidence) || 0.88)),
          aiReason: String(t.reason || 'Extracted & categorized by AI parser.').slice(0, 190),
        }));

      res.json({ transactions: cleaned });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  // 3. ML Spending Pattern Recognition & Budget Recommendations (Precision Math Engine + Deep Thinking)
  app.post('/api/ai/analyze', async (req, res) => {
    try {
      const { transactions, budgets, monthlyIncome, currency } = req.body as {
        transactions?: Array<{
          merchant: string;
          description?: string;
          amount: number;
          type: string;
          category: string;
          date: string;
          isRecurring?: boolean;
        }>;
        budgets?: Array<{ category: string; monthlyLimit: number }>;
        monthlyIncome?: number;
        currency?: string;
      };

      if (!Array.isArray(transactions) || transactions.length === 0) {
        res.status(400).json({ error: 'Add at least one transaction before running spending pattern analysis.' });
        return;
      }

      const allTx: LedgerRow[] = transactions.slice(0, 5000).map((t) => ({
        merchant: String(t.merchant || '').trim().slice(0, 100),
        description: String(t.description || '').trim().slice(0, 160),
        amount: Math.max(0, round2(Number(t.amount) || 0)),
        type: t.type === 'income' ? 'income' : 'expense',
        category: String(t.category || 'Other').slice(0, 30),
        date: String(t.date || '').slice(0, 10),
        recurring: Boolean(t.isRecurring),
      }));

      const compactBudgets: BudgetRow[] = Array.isArray(budgets)
        ? budgets.slice(0, 20).map((b) => ({
            category: String(b.category || ''),
            monthlyLimit: Math.max(0, round2(Number(b.monthlyLimit) || 0)),
          }))
        : [];

      const safeIncomeBaseline = Math.max(0, round2(Number(monthlyIncome) || 0));
      const safeCurrency =
        typeof currency === 'string' && /^[A-Z]{3}$/.test(currency.toUpperCase())
          ? currency.toUpperCase()
          : 'USD';

      // Exact deterministic financial & statistical engine across ALL rows (up to 5,000)
      const fullMetrics = computeFullLedgerMetrics(
        allTx,
        compactBudgets,
        safeIncomeBaseline,
        safeCurrency
      );

      const categoryTotalsMap = new Map(
        fullMetrics.categoryBreakdown.map((c) => [c.category, c.exactSpend])
      );

      const compactMetricsForAi = {
        ...fullMetrics,
        personBreakdown: fullMetrics.personBreakdown.slice(0, 30),
        monthlyTrend: fullMetrics.monthlyTrend.slice(-12),
      };

      const sampleLedgerForContext = allTx.slice(0, 120);

      const ai = getAiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Analyze this user's personal finance ledger in ${safeCurrency}.
CRITICAL CALCULATION ACCURACY RULES:
1. Use ONLY the exact pre-computed figures in "Verified Quantitative Ledger Engine" below for ALL totals, burn rates, annualized projections, mean/median/stdDev, Z-score outliers, per-person/merchant totals, category spends, percentages, and budget comparisons.
2. NEVER invent, approximate, or miscalculate sums, and NEVER reference any person or merchant name not present in the input data.
3. Highlight high-impact quantitative patterns (burn rate, annualized impact, category concentration, recurring ratio, statistical outliers with Z-score >= 2.0, month-over-month shifts, or top people/merchants).

Verified Quantitative Ledger Engine (computed across all ${allTx.length} transactions):
${JSON.stringify(compactMetricsForAi)}

Current Category Budgets:
${JSON.stringify(compactBudgets)}

Transaction Ledger Sample (${sampleLedgerForContext.length} of ${allTx.length} entries):
${JSON.stringify(sampleLedgerForContext)}

Generate realistic, mathematically grounded monthly budget recommendations for relevant expense categories from: ${EXPENSE_CATEGORIES.join(', ')}.
For each recommendation, set currentSpend to the EXACT exactSpend value from categoryBreakdown above, and verify that monthlySavings = max(0, currentSpend - recommendedBudget).
Keep summary concise and numeric (max 480 chars), max 5 patterns, max 4 anomalies, and max 8 actionable category budget recommendations.`,
          config: {
            systemInstruction:
              'You are a precision quantitative financial analyst and machine learning spending advisor. Every single number, percentage, burn rate, and person/merchant name you cite MUST come strictly from the Verified Quantitative Ledger Engine and transaction ledger. NEVER invent people, merchants, or numbers.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                savingsPotential: { type: Type.NUMBER },
                patterns: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      category: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      metric: { type: Type.STRING },
                    },
                    required: ['title', 'category', 'detail', 'metric'],
                  },
                },
                anomalies: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      severity: { type: Type.STRING },
                      detail: { type: Type.STRING },
                    },
                    required: ['title', 'severity', 'detail'],
                  },
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      currentSpend: { type: Type.NUMBER },
                      recommendedBudget: { type: Type.NUMBER },
                      monthlySavings: { type: Type.NUMBER },
                      priority: { type: Type.STRING },
                      actionStep: { type: Type.STRING },
                    },
                    required: [
                      'category',
                      'currentSpend',
                      'recommendedBudget',
                      'monthlySavings',
                      'priority',
                      'actionStep',
                    ],
                  },
                },
              },
              required: ['summary', 'savingsPotential', 'patterns', 'anomalies', 'recommendations'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        summary?: string;
        savingsPotential?: number;
        patterns?: Array<{ title: string; category: string; detail: string; metric: string }>;
        anomalies?: Array<{ title: string; severity: string; detail: string }>;
        recommendations?: Array<{
          category: string;
          currentSpend: number;
          recommendedBudget: number;
          monthlySavings: number;
          priority: string;
          actionStep: string;
        }>;
      };

      const validExpenseSet = new Set<string>(EXPENSE_CATEGORIES);
      const cleanRecs = (parsed.recommendations || [])
        .filter((r) => validExpenseSet.has(r.category) && Number(r.recommendedBudget) > 0)
        .slice(0, 10)
        .map((r) => {
          const exactCategorySpend = categoryTotalsMap.get(r.category) ?? Math.max(0, round2(Number(r.currentSpend) || 0));
          const recBudget = Math.max(1, Math.min(10000000, round2(Number(r.recommendedBudget))));
          const computedSavings =
            exactCategorySpend > recBudget
              ? round2(exactCategorySpend - recBudget)
              : 0;
          return {
            category: r.category,
            currentSpend: exactCategorySpend,
            recommendedBudget: recBudget,
            monthlySavings: computedSavings,
            priority: ['high', 'medium', 'low'].includes(String(r.priority).toLowerCase())
              ? String(r.priority).toLowerCase()
              : 'medium',
            actionStep: String(r.actionStep || '').slice(0, 240),
          };
        });

      const exactRecSavingsSum = round2(
        cleanRecs.reduce((sum, r) => sum + r.monthlySavings, 0)
      );
      const safeSavingsPotential =
        exactRecSavingsSum > 0
          ? exactRecSavingsSum
          : Math.max(0, Math.min(10000000, round2(Number(parsed.savingsPotential) || 0)));

      const cleanAnalysis = {
        summary: String(parsed.summary || 'Analysis completed based on your recorded transactions.').slice(0, 580),
        savingsPotential: safeSavingsPotential,
        patterns: (parsed.patterns || []).slice(0, 8).map((p) => ({
          title: String(p.title || '').slice(0, 100),
          category: String(p.category || 'Other').slice(0, 30),
          detail: String(p.detail || '').slice(0, 260),
          metric: String(p.metric || '').slice(0, 60),
        })),
        anomalies: (parsed.anomalies || []).slice(0, 6).map((a) => ({
          title: String(a.title || '').slice(0, 100),
          severity: ['high', 'medium', 'low'].includes(String(a.severity).toLowerCase())
            ? String(a.severity).toLowerCase()
            : 'medium',
          detail: String(a.detail || '').slice(0, 260),
        })),
        recommendations: cleanRecs,
        transactionCount: allTx.length,
        metrics: {
          totalExpenses: fullMetrics.totalExpenses,
          effectiveIncome: fullMetrics.effectiveIncomeUsed,
          netCashflow: fullMetrics.netCashflow,
          savingsRatePct: fullMetrics.savingsRatePct,
          dailyBurnRate: fullMetrics.dailyBurnRate,
          monthlyRunRate: fullMetrics.monthlyRunRate,
          annualizedSpend: fullMetrics.annualizedSpend,
          meanExpense: fullMetrics.expenseStats.mean,
          medianExpense: fullMetrics.expenseStats.median,
          stdDevExpense: fullMetrics.expenseStats.stdDev,
          p90Expense: fullMetrics.expenseStats.p90,
          outlierCount: fullMetrics.statisticalOutliers.length,
          recurringSharePct: fullMetrics.recurringSharePct,
          personCount: fullMetrics.personBreakdown.length,
        },
      };

      res.json(cleanAnalysis);
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  // 4. Precision AI Financial Calculator (Agentic Gemini Function Calling over Exact Math Tools)
  const CALCULATION_TOOLS: FunctionDeclaration[] = [
    {
      name: 'get_ledger_overview',
      description:
        'Compute exact full-ledger financial totals, net cashflow, savings rate, daily/weekly/monthly burn rates, annualized spend, mean/median/min/max/stdDev/P90, statistical Z-score outliers, category breakdown, per-person/name summary, and month-over-month trends across all transactions.',
      parameters: {
        type: Type.OBJECT,
        properties: {},
      },
    },
    {
      name: 'query_transactions',
      description:
        'Filter transactions by person/merchant name, category, type (expense/income/all), date range (YYYY-MM-DD), min/max amount, or recurring flag, and compute exact count, sum, average, median, min, max, standard deviation, and share of total expenses.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          nameQuery: {
            type: Type.STRING,
            description: 'Case-insensitive substring match against person/merchant name or notes.',
          },
          category: {
            type: Type.STRING,
            description: 'Exact category name such as Housing, Groceries, Dining, Transport, etc.',
          },
          type: {
            type: Type.STRING,
            description: 'Transaction type filter: expense, income, or all.',
          },
          startDate: {
            type: Type.STRING,
            description: 'Inclusive start date in YYYY-MM-DD format.',
          },
          endDate: {
            type: Type.STRING,
            description: 'Inclusive end date in YYYY-MM-DD format.',
          },
          minAmount: {
            type: Type.NUMBER,
            description: 'Minimum transaction amount.',
          },
          maxAmount: {
            type: Type.NUMBER,
            description: 'Maximum transaction amount.',
          },
          recurringOnly: {
            type: Type.BOOLEAN,
            description: 'If true, only include recurring bills/subscriptions.',
          },
        },
      },
    },
    {
      name: 'group_ledger',
      description:
        'Group and rank transactions by person (exact Name/Merchant in ledger), category, month (YYYY-MM), or dayOfWeek, returning exact totals, counts, averages, medians, min/max, % shares, and equal split per group.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          groupBy: {
            type: Type.STRING,
            description: 'Grouping dimension: person, category, month, or dayOfWeek.',
          },
          txType: {
            type: Type.STRING,
            description: 'Filter type: expense, income, or all. Defaults to expense.',
          },
          limit: {
            type: Type.INTEGER,
            description: 'Max number of top groups to return (default 25, max 50).',
          },
        },
        required: ['groupBy'],
      },
    },
    {
      name: 'calculate_expression',
      description:
        'Evaluate any arithmetic or financial formula with exact precision (supports +, -, *, /, ^, %, parentheses, sqrt, abs, round, floor, ceil, min, max, pow). ALWAYS call this instead of doing mental arithmetic.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          expression: {
            type: Type.STRING,
            description: 'Math expression to evaluate, e.g. "(1450.25 * 0.15) * 12" or "round(4200 / 3, 2)".',
          },
          label: {
            type: Type.STRING,
            description: 'Short label explaining what this calculation represents.',
          },
        },
        required: ['expression'],
      },
    },
    {
      name: 'compound_savings_projection',
      description:
        'Calculate exact future value, total contributions, and compound interest earned for savings or investments.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          initialPrincipal: {
            type: Type.NUMBER,
            description: 'Starting principal amount (0 if starting from scratch).',
          },
          monthlyContribution: {
            type: Type.NUMBER,
            description: 'Amount added every month.',
          },
          annualInterestRatePct: {
            type: Type.NUMBER,
            description: 'Annual nominal interest/return rate in percent (e.g., 7 for 7%).',
          },
          months: {
            type: Type.INTEGER,
            description: 'Total investment duration in months (e.g., 60 for 5 years).',
          },
        },
        required: ['initialPrincipal', 'monthlyContribution', 'annualInterestRatePct', 'months'],
      },
    },
    {
      name: 'loan_emi_calculator',
      description:
        'Calculate exact monthly loan/EMI payment, total repayment, and total interest cost.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          principal: {
            type: Type.NUMBER,
            description: 'Loan principal amount.',
          },
          annualInterestRatePct: {
            type: Type.NUMBER,
            description: 'Annual interest rate in percent (e.g., 8.5 for 8.5%).',
          },
          months: {
            type: Type.INTEGER,
            description: 'Loan tenure in months (e.g., 36 for 3 years).',
          },
        },
        required: ['principal', 'annualInterestRatePct', 'months'],
      },
    },
  ];

  app.post('/api/ai/calculate', async (req, res) => {
    try {
      const { question, transactions, budgets, monthlyIncome, currency, history } = req.body as {
        question?: string;
        transactions?: Array<{
          merchant: string;
          description?: string;
          amount: number;
          type: string;
          category: string;
          date: string;
          isRecurring?: boolean;
        }>;
        budgets?: Array<{ category: string; monthlyLimit: number }>;
        monthlyIncome?: number;
        currency?: string;
        history?: Array<{ question: string; answer: string }>;
      };

      const cleanQuestion = String(question || '').trim();
      if (!cleanQuestion || cleanQuestion.length > 1200) {
        res.status(400).json({ error: 'Enter a financial calculation question (1 to 1,200 characters).' });
        return;
      }

      const allTx: LedgerRow[] = Array.isArray(transactions)
        ? transactions.slice(0, 5000).map((t) => ({
            merchant: String(t.merchant || '').trim().slice(0, 100),
            description: String(t.description || '').trim().slice(0, 160),
            amount: Math.max(0, round2(Number(t.amount) || 0)),
            type: t.type === 'income' ? 'income' : 'expense',
            category: String(t.category || 'Other').slice(0, 30),
            date: String(t.date || '').slice(0, 10),
            recurring: Boolean(t.isRecurring),
          }))
        : [];

      const compactBudgets: BudgetRow[] = Array.isArray(budgets)
        ? budgets.slice(0, 20).map((b) => ({
            category: String(b.category || ''),
            monthlyLimit: Math.max(0, round2(Number(b.monthlyLimit) || 0)),
          }))
        : [];

      const safeIncomeBaseline = Math.max(0, round2(Number(monthlyIncome) || 0));
      const safeCurrency =
        typeof currency === 'string' && /^[A-Z]{3}$/.test(currency.toUpperCase())
          ? currency.toUpperCase()
          : 'USD';

      const priorContext = Array.isArray(history)
        ? history
            .slice(-4)
            .map((h) => `Previous Q: ${String(h.question || '').slice(0, 250)}\nPrevious A: ${String(h.answer || '').slice(0, 400)}`)
            .join('\n\n')
        : '';

      const systemInstruction = `You are a precision quantitative financial calculator powered by verified server-side math tools.
STRICT RULES:
1. NEVER do mental arithmetic on ledger data, percentages, averages, loans, splits, or projections. ALWAYS invoke the provided calculation tools (get_ledger_overview, query_transactions, group_ledger, calculate_expression, compound_savings_projection, loan_emi_calculator) to compute exact numbers.
2. ONLY reference people/names, categories, and amounts that actually exist in the user's ledger tools. NEVER invent random people or placeholder numbers.
3. Format monetary figures clearly in ${safeCurrency}.
4. Once all tool calls are finished, return ONLY a valid JSON object (no markdown fences) with this exact shape:
{
  "headlineLabel": "short label for the main computed metric (e.g. Total Monthly Savings)",
  "headlineValue": "formatted primary result (e.g. $1,240.50 or 24.6%)",
  "answer": "clear, concise explanation citing the exact verified numbers",
  "steps": [
    { "label": "Step description", "formula": "exact formula or operation", "result": "exact computed value" }
  ],
  "table": {
    "columns": ["Column 1", "Column 2", "..."],
    "rows": [["val1", "val2", "..."]]
  }
}
Set "table" to null if a tabular breakdown is not needed. Keep "steps" concise (2-6 steps) showing exact math.`;

      const initialPrompt = `User currency: ${safeCurrency}
Loaded ledger rows: ${allTx.length}
Monthly income baseline: ${safeIncomeBaseline}
Configured budgets: ${compactBudgets.length}
${priorContext ? `\nRecent calculation context:\n${priorContext}\n` : ''}
User calculation request:
${cleanQuestion}`;

      const contents: Content[] = [{ role: 'user', parts: [{ text: initialPrompt }] }];
      const verifiedToolTrace: Array<{ label: string; formula: string; result: string }> = [];

      const ai = getAiClient();
      let finalRawText = '';

      for (let step = 0; step < 6; step++) {
        const response = await withRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              tools: [{ functionDeclarations: CALCULATION_TOOLS }],
            },
          })
        );

        const candidateContent = response.candidates?.[0]?.content;
        const calls = response.functionCalls;

        if (!calls || calls.length === 0) {
          finalRawText = (response.text ?? '').trim();
          break;
        }

        if (candidateContent) {
          contents.push(candidateContent);
        }

        const functionResponseParts = calls.map((call) => {
          const args = (call.args || {}) as Record<string, unknown>;
          let toolResult: Record<string, unknown>;

          try {
            switch (call.name) {
              case 'get_ledger_overview': {
                const overview = computeFullLedgerMetrics(
                  allTx,
                  compactBudgets,
                  safeIncomeBaseline,
                  safeCurrency
                );
                toolResult = {
                  ...overview,
                  personBreakdown: overview.personBreakdown.slice(0, 35),
                };
                verifiedToolTrace.push({
                  label: 'Full ledger aggregation',
                  formula: `Computed exact totals & stats across ${allTx.length} rows`,
                  result: `Expenses ${overview.totalExpenses} ${safeCurrency} · Net ${overview.netCashflow} ${safeCurrency}`,
                });
                break;
              }
              case 'query_transactions': {
                const qRes = queryTransactionsCalc(allTx, {
                  nameQuery: typeof args.nameQuery === 'string' ? args.nameQuery : undefined,
                  category: typeof args.category === 'string' ? args.category : undefined,
                  type:
                    args.type === 'expense' || args.type === 'income' || args.type === 'all'
                      ? args.type
                      : undefined,
                  startDate: typeof args.startDate === 'string' ? args.startDate : undefined,
                  endDate: typeof args.endDate === 'string' ? args.endDate : undefined,
                  minAmount: typeof args.minAmount === 'number' ? args.minAmount : undefined,
                  maxAmount: typeof args.maxAmount === 'number' ? args.maxAmount : undefined,
                  recurringOnly: typeof args.recurringOnly === 'boolean' ? args.recurringOnly : undefined,
                });
                toolResult = qRes;
                verifiedToolTrace.push({
                  label: 'Filtered transaction query',
                  formula: `${qRes.matchedCount} matched rows`,
                  result: `Sum ${qRes.totalSum} ${safeCurrency} (Avg ${qRes.mean})`,
                });
                break;
              }
              case 'group_ledger': {
                const groupBy =
                  args.groupBy === 'person' ||
                  args.groupBy === 'category' ||
                  args.groupBy === 'month' ||
                  args.groupBy === 'dayOfWeek'
                    ? args.groupBy
                    : 'category';
                const txType =
                  args.txType === 'expense' || args.txType === 'income' || args.txType === 'all'
                    ? args.txType
                    : 'expense';
                const limit = typeof args.limit === 'number' ? args.limit : 25;
                const gRes = groupTransactionsCalc(allTx, groupBy, txType, limit);
                toolResult = gRes;
                verifiedToolTrace.push({
                  label: `Grouped by ${groupBy}`,
                  formula: `${gRes.totalGroups} groups across ${gRes.transactionCount} entries`,
                  result: `Total ${gRes.grandTotal} ${safeCurrency}`,
                });
                break;
              }
              case 'calculate_expression': {
                const expr = String(args.expression || '');
                const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : 'Formula evaluation';
                const evalRes = evaluateMathExpression(expr);
                toolResult = evalRes;
                verifiedToolTrace.push({
                  label,
                  formula: evalRes.expression,
                  result: String(evalRes.roundedResult),
                });
                break;
              }
              case 'compound_savings_projection': {
                const proj = computeCompoundSavings({
                  initialPrincipal: Number(args.initialPrincipal) || 0,
                  monthlyContribution: Number(args.monthlyContribution) || 0,
                  annualInterestRatePct: Number(args.annualInterestRatePct) || 0,
                  months: Number(args.months) || 12,
                });
                toolResult = proj;
                verifiedToolTrace.push({
                  label: 'Compound savings formula',
                  formula: `P=${proj.initialPrincipal}, PMT=${proj.monthlyContribution}/mo, r=${proj.annualInterestRatePct}%, n=${proj.months}m`,
                  result: `FV ${proj.futureValue} ${safeCurrency} (Interest ${proj.totalInterestEarned})`,
                });
                break;
              }
              case 'loan_emi_calculator': {
                const emi = computeLoanEmi({
                  principal: Number(args.principal) || 0,
                  annualInterestRatePct: Number(args.annualInterestRatePct) || 0,
                  months: Number(args.months) || 12,
                });
                toolResult = emi;
                verifiedToolTrace.push({
                  label: 'Loan EMI amortization formula',
                  formula: `P=${emi.principal}, r=${emi.annualInterestRatePct}%/yr, n=${emi.months}m`,
                  result: `EMI ${emi.monthlyPayment}/mo · Total Interest ${emi.totalInterest}`,
                });
                break;
              }
              default:
                toolResult = { error: `Unknown tool: ${call.name}` };
            }
          } catch (toolErr) {
            toolResult = {
              error: toolErr instanceof Error ? toolErr.message : 'Tool execution error',
            };
          }

          return {
            functionResponse: {
              id: call.id,
              name: call.name,
              response: { result: toolResult },
            },
          };
        });

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      if (!finalRawText) {
        const finalResp = await withRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            },
          })
        );
        finalRawText = (finalResp.text ?? '').trim();
      }

      // Parse structured JSON response (strip optional markdown code fences gracefully)
      const stripped = finalRawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsedOut: {
        headlineLabel?: string;
        headlineValue?: string;
        answer?: string;
        steps?: Array<{ label: string; formula: string; result: string }>;
        table?: { columns: string[]; rows: string[][] } | null;
      } | null = null;

      try {
        const jsonStart = stripped.indexOf('{');
        const jsonEnd = stripped.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd > jsonStart) {
          parsedOut = JSON.parse(stripped.slice(jsonStart, jsonEnd + 1));
        }
      } catch {
        parsedOut = null;
      }

      const cleanSteps = Array.isArray(parsedOut?.steps) && parsedOut.steps.length > 0
        ? parsedOut.steps.slice(0, 10).map((s) => ({
            label: String(s.label || '').slice(0, 120),
            formula: String(s.formula || '').slice(0, 200),
            result: String(s.result || '').slice(0, 100),
          }))
        : verifiedToolTrace.slice(0, 10);

      const cleanTable =
        parsedOut?.table &&
        Array.isArray(parsedOut.table.columns) &&
        parsedOut.table.columns.length > 0 &&
        Array.isArray(parsedOut.table.rows) &&
        parsedOut.table.rows.length > 0
          ? {
              columns: parsedOut.table.columns.slice(0, 8).map((c) => String(c).slice(0, 48)),
              rows: parsedOut.table.rows
                .slice(0, 35)
                .map((row) =>
                  Array.isArray(row) ? row.slice(0, 8).map((cell) => String(cell).slice(0, 80)) : []
                ),
            }
          : null;

      res.json({
        headlineLabel: String(parsedOut?.headlineLabel || '').slice(0, 90),
        headlineValue: String(parsedOut?.headlineValue || '').slice(0, 80),
        answer: String(parsedOut?.answer || finalRawText || 'Calculation complete.').slice(0, 2400),
        steps: cleanSteps,
        table: cleanTable,
        toolCallsExecuted: verifiedToolTrace.length,
        rowsEvaluated: allTx.length,
      });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NeonTracker server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NeonTracker server:', err);
  process.exit(1);
});
