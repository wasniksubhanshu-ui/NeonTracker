import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Info,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  formatCurrency,
  type Budget,
  type BudgetRecommendation,
  type CurrencyCode,
  type ExpenseCategory,
  type SpendingInsight,
  type Transaction,
} from '../types/finance';
import type { AnalysisQuantitativeMetrics } from '../lib/aiApi';
import { AiCalculatorPanel } from './AiCalculatorPanel';

interface InsightsViewProps {
  transactions: Transaction[];
  latestInsight: SpendingInsight | null;
  analysisMetrics: AnalysisQuantitativeMetrics | null;
  activeDatasetLabel?: string;
  budgets: Budget[];
  monthlyIncome: number;
  currency: CurrencyCode;
  transactionCount: number;
  isAnalyzing: boolean;
  analysisError: string | null;
  onRunAnalysis: () => void;
  onOpenImport: () => void;
  onApplyRecommendation: (rec: BudgetRecommendation) => Promise<void>;
  onApplyAllRecommendations: (recs: BudgetRecommendation[]) => Promise<void>;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  transactions,
  latestInsight,
  analysisMetrics,
  activeDatasetLabel,
  budgets,
  monthlyIncome,
  currency,
  transactionCount,
  isAnalyzing,
  analysisError,
  onRunAnalysis,
  onOpenImport,
  onApplyRecommendation,
  onApplyAllRecommendations,
}) => {
  const [appliedCategories, setAppliedCategories] = useState<Set<ExpenseCategory>>(new Set());
  const [applyingAll, setApplyingAll] = useState(false);

  const budgetByCategory = new Map(budgets.map((b) => [b.category, b.monthlyLimit]));

  const handleApplyOne = async (rec: BudgetRecommendation) => {
    try {
      await onApplyRecommendation(rec);
      setAppliedCategories((prev) => new Set(prev).add(rec.category));
    } catch {
      // Error surfaced via toast/handler in parent
    }
  };

  const handleApplyAll = async () => {
    if (!latestInsight || latestInsight.recommendations.length === 0) return;
    setApplyingAll(true);
    try {
      await onApplyAllRecommendations(latestInsight.recommendations);
      setAppliedCategories(new Set(latestInsight.recommendations.map((r) => r.category)));
    } catch {
      // Error surfaced via toast/handler in parent
    } finally {
      setApplyingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50 text-balance">
              Machine Learning Pattern & Budget Advisor
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Upload an Excel or CSV sheet or analyze your recorded transactions to get exact spending totals, pattern detection, and tailored monthly budget caps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              Upload Excel
            </button>

            <button
              type="button"
              onClick={onRunAnalysis}
              disabled={isAnalyzing || transactionCount === 0}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Analyzing {transactionCount} Entries...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Run AI Analysis
                </>
              )}
            </button>
          </div>
        </div>

        {/* Accessible Status & Error Feedback */}
        <div aria-live="polite" className="mt-3">
          {analysisError && (
            <div
              role="alert"
              className="mt-2 p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-300 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{analysisError}</span>
            </div>
          )}
        </div>

        {latestInsight && (
          <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-8">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Executive Assessment · {latestInsight.transactionCount} transactions analyzed
                </p>
                <p className="mt-1.5 text-sm sm:text-base text-slate-800 dark:text-slate-100 leading-relaxed">
                  {latestInsight.summary}
                </p>
              </div>
              <div className="lg:col-span-4 lg:text-right">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Estimated Monthly Savings Opportunity
                </p>
                <p className="mt-1 text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                  {formatCurrency(latestInsight.savingsPotential, currency)}
                </p>
              </div>
            </div>

            {analysisMetrics && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Daily Burn Rate</p>
                  <p className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(analysisMetrics.dailyBurnRate, currency)}/day
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Projected Annual Spend</p>
                  <p className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(analysisMetrics.annualizedSpend, currency)}/yr
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Mean / Median Expense</p>
                  <p className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCurrency(analysisMetrics.meanExpense, currency)} / {formatCurrency(analysisMetrics.medianExpense, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Savings Rate · Outliers</p>
                  <p className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {analysisMetrics.savingsRatePct.toFixed(1)}% · {analysisMetrics.outlierCount} {analysisMetrics.outlierCount === 1 ? 'spike' : 'spikes'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Interactive Precision AI Financial Calculator */}
      <AiCalculatorPanel
        transactions={transactions}
        budgets={budgets}
        monthlyIncome={monthlyIncome}
        currency={currency}
        activeDatasetLabel={activeDatasetLabel}
      />

      {latestInsight ? (
        <>
          {/* Detected Patterns + Anomalies */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
            {/* Spending Patterns */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Detected Spending Patterns
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
                Behavioral clusters and recurring habits extracted from your ledger
              </p>

              {latestInsight.patterns.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {latestInsight.patterns.map((pattern, idx) => (
                    <li key={`${pattern.title}-${idx}`} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {pattern.title}
                        </p>
                        <span className="text-xs font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                          {pattern.metric}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {pattern.category}
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {pattern.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No strong spending patterns detected yet. Add more transactions across multiple days.
                </p>
              )}
            </div>

            {/* Anomalies & Risk Flags */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Alerts & Anomalies
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
                Unusual spikes or categories trending over target
              </p>

              {latestInsight.anomalies.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {latestInsight.anomalies.map((item, idx) => {
                    const isHigh = item.severity === 'high';
                    const isMedium = item.severity === 'medium';
                    return (
                      <li key={`${item.title}-${idx}`} className="py-4 first:pt-1 last:pb-0">
                        <div className="flex items-center gap-2">
                          {isHigh ? (
                            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                          ) : isMedium ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                          ) : (
                            <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                          )}
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </p>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Priority: {item.severity.charAt(0).toUpperCase() + item.severity.slice(1)}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                          {item.detail}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                  No spending anomalies detected in your current ledger.
                </p>
              )}
            </div>
          </section>

          {/* Actionable Budget Recommendations */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
                  Recommended Monthly Budgets
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Apply individual targets or adopt the complete AI budget plan in one click
                </p>
              </div>
              {latestInsight.recommendations.length > 0 && (
                <button
                  type="button"
                  onClick={handleApplyAll}
                  disabled={applyingAll}
                  className="min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  {applyingAll ? 'Applying...' : 'Apply All Targets'}
                </button>
              )}
            </div>

            {latestInsight.recommendations.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {latestInsight.recommendations.map((rec) => {
                  const existingCap = budgetByCategory.get(rec.category);
                  const isApplied =
                    appliedCategories.has(rec.category) ||
                    (existingCap !== undefined && Math.abs(existingCap - rec.recommendedBudget) < 0.01);

                  return (
                    <div
                      key={rec.category}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                            {rec.category}
                          </h4>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {rec.priority.charAt(0).toUpperCase() + rec.priority.slice(1)} priority
                            {rec.monthlySavings > 0
                              ? ` · Save ~${formatCurrency(rec.monthlySavings, currency)}/mo`
                              : ''}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {rec.actionStep}
                        </p>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 shrink-0">
                        <div className="text-left sm:text-right font-mono tabular-nums">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Current spend: {formatCurrency(rec.currentSpend, currency)}
                          </p>
                          <p className="text-sm font-semibold text-teal-700 dark:text-teal-400 mt-0.5">
                            Target: {formatCurrency(rec.recommendedBudget, currency)}/mo
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleApplyOne(rec)}
                          className={`min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                            isApplied
                              ? 'border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                              : 'bg-teal-700 text-white hover:bg-teal-800'
                          }`}
                        >
                          {isApplied ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              Applied
                            </>
                          ) : (
                            'Apply Budget'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No budget adjustments recommended right now.
              </p>
            )}
          </section>
        </>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready to analyze your spending patterns
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
            Click &ldquo;Run AI Analysis&rdquo; above to evaluate your transactions, detect recurring costs, and receive personalized monthly budget caps.
          </p>
        </div>
      )}
    </div>
  );
};
