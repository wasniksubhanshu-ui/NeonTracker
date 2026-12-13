import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  formatCompactCurrency,
  formatCurrency,
  type ActiveTab,
  type Budget,
  type CurrencyCode,
  type SpendingInsight,
  type Transaction,
  type TransactionCategory,
} from '../types/finance';

interface OverviewViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  latestInsight: SpendingInsight | null;
  monthlyIncome: number;
  currency: CurrencyCode;
  isAnalyzing: boolean;
  onRunAnalysis: () => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenAddModal: () => void;
  onOpenImport: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  transactions,
  budgets,
  latestInsight,
  monthlyIncome,
  currency,
  isAnalyzing,
  onRunAnalysis,
  onNavigate,
  onOpenAddModal,
  onOpenImport,
  onEditTransaction,
}) => {
  const stats = useMemo(() => {
    const expenses = transactions.filter((t) => t.type === 'expense');
    const incomeEntries = transactions.filter((t) => t.type === 'income');
    const totalExpenses = expenses.reduce((sum, t) => sum + t.amount, 0);
    const recordedIncome = incomeEntries.reduce((sum, t) => sum + t.amount, 0);
    const effectiveIncome = recordedIncome > 0 ? recordedIncome : monthlyIncome;
    const netCashflow = effectiveIncome - totalExpenses;
    const savingsRate = effectiveIncome > 0 ? (netCashflow / effectiveIncome) * 100 : 0;
    const totalBudgeted = budgets.reduce((sum, b) => sum + b.monthlyLimit, 0);
    const budgetUtilization = totalBudgeted > 0 ? (totalExpenses / totalBudgeted) * 100 : 0;
    const recurringTotal = expenses
      .filter((t) => t.isRecurring)
      .reduce((sum, t) => sum + t.amount, 0);

    return {
      totalExpenses,
      effectiveIncome,
      netCashflow,
      savingsRate,
      totalBudgeted,
      budgetUtilization,
      recurringTotal,
      expenseCount: expenses.length,
    };
  }, [transactions, budgets, monthlyIncome]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<TransactionCategory, number>();
    for (const t of transactions) {
      if (t.type !== 'expense') continue;
      map.set(t.category, (map.get(t.category) || 0) + t.amount);
    }
    const total = Array.from(map.values()).reduce((a, b) => a + b, 0);
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        share: total > 0 ? Math.round((amount / total) * 100) : 0,
        color: CATEGORY_COLORS[category] || '#64748B',
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  const dailyTrend = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const t of transactions) {
      if (t.type !== 'expense') continue;
      byDate.set(t.date, (byDate.get(t.date) || 0) + t.amount);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, spend]) => ({
        date,
        label: date.slice(5), // MM-DD
        spend: Math.round(spend * 100) / 100,
      }));
  }, [transactions]);

  const recentTransactions = useMemo(() => transactions.slice(0, 6), [transactions]);

  const overBudgetCount = useMemo(() => {
    const spentByCat = new Map<string, number>();
    for (const t of transactions) {
      if (t.type !== 'expense') continue;
      spentByCat.set(t.category, (spentByCat.get(t.category) || 0) + t.amount);
    }
    return budgets.filter((b) => (spentByCat.get(b.category) || 0) > b.monthlyLimit).length;
  }, [transactions, budgets]);

  return (
    <div className="space-y-6">
      {/* KPI Strip — 4 columns on desktop, 2x2 on mobile */}
      <section aria-label="Financial summary metrics">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Expenses
            </p>
            <p className="mt-2 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {formatCurrency(stats.totalExpenses, currency)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {stats.expenseCount} entries · {formatCompactCurrency(stats.recurringTotal, currency)} recurring
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Net Cashflow
            </p>
            <p
              className={`mt-2 text-xl sm:text-2xl font-semibold font-mono tabular-nums ${
                stats.netCashflow >= 0
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {stats.netCashflow >= 0 ? '+' : ''}
              {formatCurrency(stats.netCashflow, currency)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
              {stats.netCashflow >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" aria-hidden="true" />
              )}
              <span>
                {stats.netCashflow >= 0 ? 'Surplus' : 'Deficit'} vs {formatCompactCurrency(stats.effectiveIncome, currency)}
              </span>
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Budget Pace
            </p>
            <p className="mt-2 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {stats.totalBudgeted > 0 ? `${Math.round(stats.budgetUtilization)}%` : '—'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
              {overBudgetCount > 0 ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  <span>{overBudgetCount} {overBudgetCount === 1 ? 'category' : 'categories'} over cap</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span>{budgets.length > 0 ? 'All budgets on track' : 'Set category budgets'}</span>
                </>
              )}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Savings Rate
            </p>
            <p className="mt-2 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {stats.effectiveIncome > 0 ? `${Math.max(-100, Math.round(stats.savingsRate))}%` : '—'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {latestInsight && latestInsight.savingsPotential > 0
                ? `+${formatCompactCurrency(latestInsight.savingsPotential, currency)}/mo AI opportunity`
                : 'Target 20% monthly savings'}
            </p>
          </div>
        </div>
      </section>

      {/* Main Analytics Row */}
      <section aria-label="Spending charts" className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Daily Spending Trend */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
                Daily Outflow Pattern
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Expense distribution across recent spending days
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[44px] px-2 -mr-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-lg"
            >
              Full ledger
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {dailyTrend.length > 0 ? (
            <div className="h-60 sm:h-64 w-full" role="img" aria-label="Area chart of daily expenses over recent days">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0D9488" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#0D9488" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-slate-200 dark:text-slate-800" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => formatCompactCurrency(v, currency)}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatCurrency(Number(value) || 0, currency), 'Spent']}
                    labelFormatter={(label: unknown) => `Date: ${String(label)}`}
                    contentStyle={{
                      backgroundColor: 'var(--tooltip-bg, #0F172A)',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="spend"
                    stroke="#0F766E"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#spendGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No file or transactions uploaded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Upload your CSV or Excel file to analyze only the people and transactions in your sheet, or add an entry manually.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  Upload CSV / Excel
                </button>
                <button
                  type="button"
                  onClick={onOpenAddModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add Manually
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
                Category Allocation
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                ML-classified spending share
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[44px] px-2 -mr-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-lg"
            >
              Budgets
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {categoryBreakdown.length > 0 ? (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5 flex-1">
              <div className="w-40 h-40 shrink-0" role="img" aria-label="Donut chart of expenses by category">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={46}
                      outerRadius={72}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {categoryBreakdown.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatCurrency(Number(value) || 0, currency)}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul className="w-full space-y-2.5 text-sm">
                {categoryBreakdown.slice(0, 5).map((item) => (
                  <li key={item.category} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="text-slate-700 dark:text-slate-200 truncate">
                        {item.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-xs sm:text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {formatCompactCurrency(item.amount, currency)}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 w-8 text-right">
                        {item.share}%
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex-1 min-h-[200px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Categories appear once expenses are added.
            </div>
          )}
        </div>
      </section>

      {/* Bottom Split: Recent Ledger + AI Advisor Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Recent Transactions */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white min-h-[44px] px-2 -mr-2 whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              View all ({transactions.length})
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentTransactions.length > 0 ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTransactions.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="w-full py-3.5 min-h-[60px] flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.merchant}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        <span>{tx.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{tx.date}</span>
                        {tx.isRecurring && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Recurring</span>
                          </>
                        )}
                        {tx.aiCategorized && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>ML {Math.round(tx.aiConfidence * 100)}%</span>
                          </>
                        )}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums shrink-0 ${
                        tx.type === 'income'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '−'}
                      {formatCurrency(tx.amount, currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No transactions recorded yet.
            </p>
          )}
        </div>

        {/* AI Pattern Brief */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
                ML Spending Brief
              </h2>
              <button
                type="button"
                onClick={onRunAnalysis}
                disabled={isAnalyzing || transactions.length === 0}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-50 min-h-[44px] px-2 -mr-2 whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {isAnalyzing ? 'Analyzing...' : 'Refresh'}
              </button>
            </div>

            {latestInsight ? (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {latestInsight.summary}
                </p>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {latestInsight.patterns.slice(0, 2).map((p, idx) => (
                    <div key={`${p.title}-${idx}`} className="py-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {p.title}
                        </p>
                        <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {p.metric}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {p.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Run machine learning analysis on your transactions to surface hidden spending patterns, recurring subscription drift, and personalized monthly budget caps.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('insights')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-700 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <span>Open Budget Recommendations</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
};
