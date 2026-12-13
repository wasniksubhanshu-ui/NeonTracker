export interface LedgerRow {
  merchant: string;
  description?: string;
  amount: number;
  type: 'expense' | 'income';
  category: string;
  date: string;
  recurring: boolean;
}

export interface BudgetRow {
  category: string;
  monthlyLimit: number;
}

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round4(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export function sumExact(values: number[]): number {
  let cents = 0;
  for (const v of values) {
    if (Number.isFinite(v)) {
      cents += Math.round(v * 100);
    }
  }
  return cents / 100;
}

export function computeDescriptiveStats(values: number[]) {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const count = clean.length;
  if (count === 0) {
    return {
      count: 0,
      sum: 0,
      mean: 0,
      median: 0,
      min: 0,
      max: 0,
      stdDev: 0,
      p90: 0,
    };
  }

  const sum = sumExact(clean);
  const mean = sum / count;
  const mid = Math.floor(count / 2);
  const median = count % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
  const min = clean[0];
  const max = clean[count - 1];

  const variance =
    clean.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / count;
  const stdDev = Math.sqrt(variance);

  const p90Index = Math.min(count - 1, Math.max(0, Math.ceil(count * 0.9) - 1));
  const p90 = clean[p90Index];

  return {
    count,
    sum: round2(sum),
    mean: round2(mean),
    median: round2(median),
    min: round2(min),
    max: round2(max),
    stdDev: round2(stdDev),
    p90: round2(p90),
  };
}

export interface FullLedgerMetrics {
  currency: string;
  totalTransactionsAnalyzed: number;
  expenseCount: number;
  incomeCount: number;
  dateRange: { start: string; end: string; spanDays: number; activeMonths: number } | null;
  totalExpenses: number;
  recordedIncome: number;
  monthlyIncomeBaseline: number;
  effectiveIncomeUsed: number;
  netCashflow: number;
  savingsRatePct: number;
  expenseToIncomePct: number;
  dailyBurnRate: number;
  weeklyBurnRate: number;
  monthlyRunRate: number;
  annualizedSpend: number;
  annualizedNetCashflow: number;
  recurringExpenseTotal: number;
  recurringExpenseCount: number;
  recurringSharePct: number;
  weekendSpend: number;
  weekdaySpend: number;
  expenseStats: ReturnType<typeof computeDescriptiveStats>;
  statisticalOutliers: Array<{
    merchant: string;
    category: string;
    date: string;
    amount: number;
    zScore: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    exactSpend: number;
    sharePct: number;
    transactionCount: number;
    averageTicket: number;
    currentBudgetLimit: number | null;
    overBudgetBy: number;
    budgetUtilizationPct: number | null;
  }>;
  personBreakdown: Array<{
    name: string;
    totalExpense: number;
    totalIncome: number;
    netAmount: number;
    transactionCount: number;
    averageExpense: number;
    shareOfExpensesPct: number;
    topCategory: string;
  }>;
  monthlyTrend: Array<{
    month: string;
    expenses: number;
    income: number;
    net: number;
    transactionCount: number;
    momExpenseChangePct: number | null;
  }>;
  largestSingleExpenses: Array<{
    merchant: string;
    category: string;
    date: string;
    amount: number;
  }>;
}

export function computeFullLedgerMetrics(
  allTx: LedgerRow[],
  budgets: BudgetRow[],
  monthlyIncomeBaseline: number,
  currency: string
): FullLedgerMetrics {
  const budgetMap = new Map(budgets.map((b) => [b.category, b.monthlyLimit]));
  const expenses = allTx.filter((t) => t.type === 'expense');
  const incomes = allTx.filter((t) => t.type === 'income');

  const totalExpenses = sumExact(expenses.map((t) => t.amount));
  const recordedIncome = sumExact(incomes.map((t) => t.amount));
  const safeBaseline = Math.max(0, round2(monthlyIncomeBaseline));
  const effectiveIncome = recordedIncome > 0 ? recordedIncome : safeBaseline;
  const netCashflow = round2(effectiveIncome - totalExpenses);
  const savingsRatePct =
    effectiveIncome > 0 ? round2((netCashflow / effectiveIncome) * 100) : 0;
  const expenseToIncomePct =
    effectiveIncome > 0 ? round2((totalExpenses / effectiveIncome) * 100) : 0;

  // Date span & burn rates
  const validDates = allTx
    .map((t) => t.date)
    .filter((d) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d))
    .sort();

  const distinctMonths = new Set(validDates.map((d) => d.slice(0, 7)));
  let spanDays = 30;
  let dateRange: FullLedgerMetrics['dateRange'] = null;
  if (validDates.length > 0) {
    const start = validDates[0];
    const end = validDates[validDates.length - 1];
    const startMs = Date.parse(`${start}T00:00:00Z`);
    const endMs = Date.parse(`${end}T00:00:00Z`);
    spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    dateRange = {
      start,
      end,
      spanDays,
      activeMonths: Math.max(1, distinctMonths.size),
    };
  }

  const effectiveDaysForBurn = validDates.length > 0 ? spanDays : 30;
  const dailyBurnRate = round2(totalExpenses / effectiveDaysForBurn);
  const weeklyBurnRate = round2(dailyBurnRate * 7);
  const monthlyRunRate =
    distinctMonths.size > 1
      ? round2(totalExpenses / distinctMonths.size)
      : round2(dailyBurnRate * 30.4375);
  const annualizedSpend = round2(monthlyRunRate * 12);
  const monthlyEffectiveIncome =
    recordedIncome > 0 && distinctMonths.size > 1
      ? round2(recordedIncome / distinctMonths.size)
      : effectiveIncome;
  const annualizedNetCashflow = round2((monthlyEffectiveIncome - monthlyRunRate) * 12);

  // Recurring & weekday/weekend
  const recurringExpenses = expenses.filter((t) => t.recurring);
  const recurringExpenseTotal = sumExact(recurringExpenses.map((t) => t.amount));
  const recurringSharePct =
    totalExpenses > 0 ? round2((recurringExpenseTotal / totalExpenses) * 100) : 0;

  let weekendCents = 0;
  let weekdayCents = 0;

  // Category, person, and monthly maps
  const categoryMap = new Map<string, { cents: number; count: number }>();
  const personMap = new Map<
    string,
    {
      expenseCents: number;
      incomeCents: number;
      expenseCount: number;
      totalCount: number;
      categoryCounts: Map<string, number>;
    }
  >();
  const monthMap = new Map<
    string,
    { expenseCents: number; incomeCents: number; count: number }
  >();

  for (const tx of allTx) {
    const amtCents = Math.round(tx.amount * 100);
    const pEntry = personMap.get(tx.merchant) || {
      expenseCents: 0,
      incomeCents: 0,
      expenseCount: 0,
      totalCount: 0,
      categoryCounts: new Map<string, number>(),
    };
    pEntry.totalCount += 1;
    pEntry.categoryCounts.set(
      tx.category,
      (pEntry.categoryCounts.get(tx.category) || 0) + 1
    );
    if (tx.type === 'expense') {
      pEntry.expenseCents += amtCents;
      pEntry.expenseCount += 1;
    } else {
      pEntry.incomeCents += amtCents;
    }
    personMap.set(tx.merchant, pEntry);

    if (/^[0-9]{4}-[0-9]{2}/.test(tx.date)) {
      const mKey = tx.date.slice(0, 7);
      const mEntry = monthMap.get(mKey) || { expenseCents: 0, incomeCents: 0, count: 0 };
      if (tx.type === 'expense') mEntry.expenseCents += amtCents;
      else mEntry.incomeCents += amtCents;
      mEntry.count += 1;
      monthMap.set(mKey, mEntry);
    }

    if (tx.type === 'expense') {
      const cEntry = categoryMap.get(tx.category) || { cents: 0, count: 0 };
      cEntry.cents += amtCents;
      cEntry.count += 1;
      categoryMap.set(tx.category, cEntry);

      const dObj = new Date(`${tx.date}T12:00:00Z`);
      if (!Number.isNaN(dObj.getTime())) {
        const day = dObj.getUTCDay();
        if (day === 0 || day === 6) weekendCents += amtCents;
        else weekdayCents += amtCents;
      }
    }
  }

  // Descriptive stats & Z-score outliers on expenses
  const expenseStats = computeDescriptiveStats(expenses.map((e) => e.amount));
  const statisticalOutliers =
    expenseStats.stdDev > 0 && expenses.length >= 4
      ? expenses
          .map((e) => ({
            merchant: e.merchant,
            category: e.category,
            date: e.date,
            amount: round2(e.amount),
            zScore: round2((e.amount - expenseStats.mean) / expenseStats.stdDev),
          }))
          .filter((o) => o.zScore >= 2.0)
          .sort((a, b) => b.zScore - a.zScore)
          .slice(0, 10)
      : [];

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, info]) => {
      const exactSpend = info.cents / 100;
      const budgetLimit = budgetMap.get(category) ?? null;
      return {
        category,
        exactSpend,
        sharePct: totalExpenses > 0 ? round2((exactSpend / totalExpenses) * 100) : 0,
        transactionCount: info.count,
        averageTicket: info.count > 0 ? round2(exactSpend / info.count) : 0,
        currentBudgetLimit: budgetLimit,
        overBudgetBy:
          budgetLimit !== null && exactSpend > budgetLimit
            ? round2(exactSpend - budgetLimit)
            : 0,
        budgetUtilizationPct:
          budgetLimit !== null && budgetLimit > 0
            ? round2((exactSpend / budgetLimit) * 100)
            : null,
      };
    })
    .sort((a, b) => b.exactSpend - a.exactSpend);

  const personBreakdown = Array.from(personMap.entries())
    .map(([name, info]) => {
      const totalExpense = info.expenseCents / 100;
      const totalIncome = info.incomeCents / 100;
      let topCategory = 'Other';
      let topCatCount = -1;
      for (const [cat, cnt] of info.categoryCounts.entries()) {
        if (cnt > topCatCount) {
          topCatCount = cnt;
          topCategory = cat;
        }
      }
      return {
        name,
        totalExpense,
        totalIncome,
        netAmount: round2(totalIncome - totalExpense),
        transactionCount: info.totalCount,
        averageExpense:
          info.expenseCount > 0 ? round2(totalExpense / info.expenseCount) : 0,
        shareOfExpensesPct:
          totalExpenses > 0 ? round2((totalExpense / totalExpenses) * 100) : 0,
        topCategory,
      };
    })
    .sort((a, b) => b.totalExpense + b.totalIncome - (a.totalExpense + a.totalIncome));

  const sortedMonths = Array.from(monthMap.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const monthlyTrend = sortedMonths.map(([month, info], idx) => {
    const exp = info.expenseCents / 100;
    const inc = info.incomeCents / 100;
    const prevExp = idx > 0 ? sortedMonths[idx - 1][1].expenseCents / 100 : null;
    const momExpenseChangePct =
      prevExp !== null && prevExp > 0
        ? round2(((exp - prevExp) / prevExp) * 100)
        : null;
    return {
      month,
      expenses: exp,
      income: inc,
      net: round2(inc - exp),
      transactionCount: info.count,
      momExpenseChangePct,
    };
  });

  const largestSingleExpenses = [...expenses]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8)
    .map((e) => ({
      merchant: e.merchant,
      category: e.category,
      date: e.date,
      amount: round2(e.amount),
    }));

  return {
    currency,
    totalTransactionsAnalyzed: allTx.length,
    expenseCount: expenses.length,
    incomeCount: incomes.length,
    dateRange,
    totalExpenses,
    recordedIncome,
    monthlyIncomeBaseline: safeBaseline,
    effectiveIncomeUsed: effectiveIncome,
    netCashflow,
    savingsRatePct,
    expenseToIncomePct,
    dailyBurnRate,
    weeklyBurnRate,
    monthlyRunRate,
    annualizedSpend,
    annualizedNetCashflow,
    recurringExpenseTotal,
    recurringExpenseCount: recurringExpenses.length,
    recurringSharePct,
    weekendSpend: weekendCents / 100,
    weekdaySpend: weekdayCents / 100,
    expenseStats,
    statisticalOutliers,
    categoryBreakdown,
    personBreakdown,
    monthlyTrend,
    largestSingleExpenses,
  };
}

export interface TransactionQueryFilters {
  nameQuery?: string;
  category?: string;
  type?: 'expense' | 'income' | 'all';
  startDate?: string;
  endDate?: string;
  minAmount?: number;
  maxAmount?: number;
  recurringOnly?: boolean;
}

export function queryTransactionsCalc(
  allTx: LedgerRow[],
  filters: TransactionQueryFilters
) {
  const totalExpensesAll = sumExact(
    allTx.filter((t) => t.type === 'expense').map((t) => t.amount)
  );
  const nameLower = filters.nameQuery?.trim().toLowerCase() || '';
  const catLower = filters.category?.trim().toLowerCase() || '';

  const matched = allTx.filter((tx) => {
    if (filters.type && filters.type !== 'all' && tx.type !== filters.type) {
      return false;
    }
    if (nameLower) {
      const mLower = tx.merchant.toLowerCase();
      const dLower = (tx.description || '').toLowerCase();
      if (!mLower.includes(nameLower) && !dLower.includes(nameLower)) {
        return false;
      }
    }
    if (catLower && tx.category.toLowerCase() !== catLower) {
      return false;
    }
    if (filters.startDate && tx.date < filters.startDate) {
      return false;
    }
    if (filters.endDate && tx.date > filters.endDate) {
      return false;
    }
    if (typeof filters.minAmount === 'number' && tx.amount < filters.minAmount) {
      return false;
    }
    if (typeof filters.maxAmount === 'number' && tx.amount > filters.maxAmount) {
      return false;
    }
    if (filters.recurringOnly && !tx.recurring) {
      return false;
    }
    return true;
  });

  const stats = computeDescriptiveStats(matched.map((t) => t.amount));
  const expenseSum = sumExact(
    matched.filter((t) => t.type === 'expense').map((t) => t.amount)
  );
  const incomeSum = sumExact(
    matched.filter((t) => t.type === 'income').map((t) => t.amount)
  );

  return {
    filtersApplied: filters,
    matchedCount: matched.length,
    totalSum: stats.sum,
    expenseSum,
    incomeSum,
    netSum: round2(incomeSum - expenseSum),
    mean: stats.mean,
    median: stats.median,
    min: stats.min,
    max: stats.max,
    stdDev: stats.stdDev,
    pctOfAllExpenses:
      totalExpensesAll > 0 ? round2((expenseSum / totalExpensesAll) * 100) : 0,
    topMatchedRows: [...matched]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 15)
      .map((t) => ({
        date: t.date,
        name: t.merchant,
        category: t.category,
        type: t.type,
        amount: round2(t.amount),
      })),
  };
}

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function groupTransactionsCalc(
  allTx: LedgerRow[],
  groupBy: 'person' | 'category' | 'month' | 'dayOfWeek',
  txType: 'expense' | 'income' | 'all' = 'expense',
  limit = 25
) {
  const filtered =
    txType === 'all' ? allTx : allTx.filter((t) => t.type === txType);

  const buckets = new Map<string, number[]>();

  for (const tx of filtered) {
    let key = 'Other';
    if (groupBy === 'person') {
      key = tx.merchant;
    } else if (groupBy === 'category') {
      key = tx.category;
    } else if (groupBy === 'month') {
      key = /^[0-9]{4}-[0-9]{2}/.test(tx.date) ? tx.date.slice(0, 7) : 'Unknown';
    } else if (groupBy === 'dayOfWeek') {
      const d = new Date(`${tx.date}T12:00:00Z`);
      key = Number.isNaN(d.getTime()) ? 'Unknown' : DAY_NAMES[d.getUTCDay()];
    }
    const list = buckets.get(key) || [];
    list.push(tx.amount);
    buckets.set(key, list);
  }

  const grandTotal = sumExact(filtered.map((t) => t.amount));

  const groups = Array.from(buckets.entries())
    .map(([label, amounts]) => {
      const stats = computeDescriptiveStats(amounts);
      return {
        label,
        total: stats.sum,
        count: stats.count,
        average: stats.mean,
        median: stats.median,
        min: stats.min,
        max: stats.max,
        sharePct: grandTotal > 0 ? round2((stats.sum / grandTotal) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    groupBy,
    txType,
    totalGroups: groups.length,
    grandTotal,
    transactionCount: filtered.length,
    equalSplitPerGroup: groups.length > 0 ? round2(grandTotal / groups.length) : 0,
    groups: groups.slice(0, Math.min(50, Math.max(1, limit))),
  };
}

export function computeCompoundSavings(params: {
  initialPrincipal: number;
  monthlyContribution: number;
  annualInterestRatePct: number;
  months: number;
}) {
  const principal = Math.max(0, Number(params.initialPrincipal) || 0);
  const monthly = Number(params.monthlyContribution) || 0;
  const annualRate = Math.max(0, Math.min(100, Number(params.annualInterestRatePct) || 0));
  const months = Math.max(1, Math.min(1200, Math.round(Number(params.months) || 12)));

  const r = annualRate / 100 / 12;
  let futureValue: number;
  if (r === 0) {
    futureValue = principal + monthly * months;
  } else {
    const compoundFactor = Math.pow(1 + r, months);
    futureValue = principal * compoundFactor + monthly * ((compoundFactor - 1) / r);
  }

  const totalContributions = principal + monthly * months;
  const totalInterestEarned = futureValue - totalContributions;

  return {
    initialPrincipal: round2(principal),
    monthlyContribution: round2(monthly),
    annualInterestRatePct: round4(annualRate),
    months,
    years: round2(months / 12),
    totalContributions: round2(totalContributions),
    totalInterestEarned: round2(totalInterestEarned),
    futureValue: round2(futureValue),
  };
}

export function computeLoanEmi(params: {
  principal: number;
  annualInterestRatePct: number;
  months: number;
}) {
  const principal = Math.max(0, Number(params.principal) || 0);
  const annualRate = Math.max(0, Math.min(100, Number(params.annualInterestRatePct) || 0));
  const months = Math.max(1, Math.min(600, Math.round(Number(params.months) || 12)));

  const r = annualRate / 100 / 12;
  let monthlyPayment: number;
  if (r === 0) {
    monthlyPayment = principal / months;
  } else {
    const factor = Math.pow(1 + r, months);
    monthlyPayment = (principal * r * factor) / (factor - 1);
  }

  const totalPayment = monthlyPayment * months;
  const totalInterest = totalPayment - principal;

  return {
    principal: round2(principal),
    annualInterestRatePct: round4(annualRate),
    months,
    years: round2(months / 12),
    monthlyPayment: round2(monthlyPayment),
    totalInterest: round2(totalInterest),
    totalPayment: round2(totalPayment),
    interestToPrincipalPct:
      principal > 0 ? round2((totalInterest / principal) * 100) : 0,
  };
}

// Safe recursive-descent arithmetic expression evaluator (no eval/Function)
type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: string }
  | { type: 'fn'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const ALLOWED_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x, d = 0) => {
    const f = Math.pow(10, Math.round(d));
    return Math.round(x * f) / f;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
  pow: (a, b) => Math.pow(a, b),
};

function tokenizeMath(raw: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = raw.replace(/,/g, '').trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) {
        throw new Error(`Invalid number "${numStr}"`);
      }
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let name = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        name += s[i++];
      }
      const lower = name.toLowerCase();
      if (!(lower in ALLOWED_FUNCTIONS)) {
        throw new Error(`Unsupported function "${name}"`);
      }
      tokens.push({ type: 'fn', value: lower });
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression`);
  }
  return tokens;
}

export function evaluateMathExpression(expression: string): {
  expression: string;
  exactResult: number;
  roundedResult: number;
} {
  const cleaned = String(expression || '').trim();
  if (!cleaned || cleaned.length > 300) {
    throw new Error('Expression must be between 1 and 300 characters.');
  }

  const tokens = tokenizeMath(cleaned);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      ['*', '/', '%'].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '*') left = left * right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left = left / right;
      } else {
        if (right === 0) throw new Error('Modulo by zero');
        left = left % right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'num') {
      consume();
      // Support postfix percentage literal like 15% => 0.15 when followed by non-number/end
      if (
        peek()?.type === 'op' &&
        (peek() as { value: string }).value === '%' &&
        (tokens[pos + 1] === undefined ||
          tokens[pos + 1].type === 'rparen' ||
          tokens[pos + 1].type === 'comma' ||
          (tokens[pos + 1].type === 'op' &&
            ['+', '-', '*', '/', '^'].includes((tokens[pos + 1] as { value: string }).value)))
      ) {
        consume();
        return tok.value / 100;
      }
      return tok.value;
    }

    if (tok.type === 'fn') {
      consume();
      if (peek()?.type !== 'lparen') {
        throw new Error(`Expected "(" after function ${tok.value}`);
      }
      consume();
      const args: number[] = [];
      if (peek()?.type !== 'rparen') {
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.type !== 'rparen') {
        throw new Error(`Expected ")" after arguments to ${tok.value}`);
      }
      consume();
      return ALLOWED_FUNCTIONS[tok.value](...args);
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")"');
      }
      consume();
      return val;
    }

    throw new Error('Invalid syntax in expression');
  }

  const result = parseExpression();
  if (pos !== tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Calculation resulted in a non-finite number');
  }

  return {
    expression: cleaned,
    exactResult: round4(result),
    roundedResult: round2(result),
  };
}
