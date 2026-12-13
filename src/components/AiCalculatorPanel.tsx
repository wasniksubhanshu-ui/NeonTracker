import React, { useState } from 'react';
import {
  AlertCircle,
  Calculator,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  calculateWithAI,
  type AiCalculationResponse,
} from '../lib/aiApi';
import type { Budget, CurrencyCode, Transaction } from '../types/finance';

interface AiCalculatorPanelProps {
  transactions: Transaction[];
  budgets: Budget[];
  monthlyIncome: number;
  currency: CurrencyCode;
  activeDatasetLabel?: string;
}

interface CalculationHistoryItem {
  id: string;
  question: string;
  result: AiCalculationResponse;
}

export const AiCalculatorPanel: React.FC<AiCalculatorPanelProps> = ({
  transactions,
  budgets,
  monthlyIncome,
  currency,
  activeDatasetLabel,
}) => {
  const [question, setQuestion] = useState('');
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<CalculationHistoryItem[]>([]);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const hasLedger = transactions.length > 0;

  const quickPrompts = hasLedger
    ? [
        'Calculate total spend, count, and percentage share for each person/name in my file',
        'Calculate daily burn rate, monthly run rate, and 12-month projected spend',
        'Calculate mean, median, standard deviation, and any statistical outlier expenses',
        'If I cut my top 2 expense categories by 15%, how much do I save in 1 year and in 5 years invested at 7%?',
        'Split my total expenses equally across all people in the uploaded data',
      ]
    : [
        `Calculate monthly EMI and total interest for a 25,000 ${currency} loan at 8.5% annual interest for 36 months`,
        `If I save 500 ${currency} per month for 5 years at 7% annual return, what is the final value and interest earned?`,
        `Calculate net total after 15% discount and 18% tax on 1,850 ${currency}`,
      ];

  const runCalculation = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isCalculating) return;

    setError(null);
    setIsCalculating(true);

    try {
      const historyPayload = entries.slice(-4).map((e) => ({
        question: e.question,
        answer: e.result.answer,
      }));

      const result = await calculateWithAI({
        question: trimmed,
        transactions,
        budgets,
        monthlyIncome,
        currency,
        history: historyPayload,
      });

      const id = `calc_${Date.now()}`;
      setEntries((prev) => [{ id, question: trimmed, result }, ...prev]);
      setExpandedSteps((prev) => ({ ...prev, [id]: true }));
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete calculation.');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runCalculation(question);
  };

  const toggleSteps = (id: string) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      aria-labelledby="ai-calculator-heading"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <h3
              id="ai-calculator-heading"
              className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              AI Financial Calculator
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            {hasLedger
              ? `Ask for exact totals, per-person splits, burn rates, averages, percentages, compound savings, or loan EMI across ${activeDatasetLabel ? `"${activeDatasetLabel}"` : 'your active file'} (${transactions.length} entries · ${currency}).`
              : `Ask for compound savings projections, loan EMI, tax/percentage formulas, or upload a CSV/Excel file to run exact calculations on your data (${currency}).`}
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setEntries([]);
              setError(null);
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 self-start whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear Results
          </button>
        )}
      </div>

      {/* Calculation Query Form */}
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
        <label htmlFor="ai-calc-input" className="sr-only">
          Enter a financial calculation question
        </label>
        <input
          id="ai-calc-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isCalculating}
          placeholder={
            hasLedger
              ? 'e.g. Calculate total & % share per person, or 5-year savings if I cut top category by 20%...'
              : 'e.g. Calculate EMI for 15,000 at 9% for 24 months, or compound savings...'
          }
          className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
        />
        <button
          type="submit"
          disabled={isCalculating || !question.trim()}
          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          {isCalculating ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
              Calculating...
            </>
          ) : (
            <>
              <CornerDownLeft className="w-4 h-4" aria-hidden="true" />
              Calculate
            </>
          )}
        </button>
      </form>

      {/* Quick Calculation Suggestions */}
      <div className="mt-3 flex flex-wrap gap-2">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={isCalculating}
            onClick={() => void runCalculation(prompt)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 text-left transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Accessible Live Region for Error / Results */}
      <div aria-live="polite" className="mt-4">
        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-300 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {entries.length > 0 && (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {entries.map((entry) => {
              const isStepsOpen = Boolean(expandedSteps[entry.id]);
              return (
                <article key={entry.id} className="py-5 first:pt-4 last:pb-0 space-y-3.5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Question: <span className="text-slate-800 dark:text-slate-200">{entry.question}</span>
                  </p>

                  {/* Highlighted Primary Numeric Result */}
                  {entry.result.headlineValue && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {entry.result.headlineLabel || 'Calculated Result'}
                      </span>
                      <span className="text-xl sm:text-2xl font-semibold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {entry.result.headlineValue}
                      </span>
                    </div>
                  )}

                  {/* Narrative Answer */}
                  <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                    {entry.result.answer}
                  </p>

                  {/* Optional Breakdown Table */}
                  {entry.result.table && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            {entry.result.table.columns.map((col, cIdx) => (
                              <th
                                key={`${col}-${cIdx}`}
                                scope="col"
                                className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${
                                  cIdx > 0 ? 'text-right' : 'text-left'
                                }`}
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.result.table.rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              {row.map((cell, cellIdx) => (
                                <td
                                  key={cellIdx}
                                  className={`px-3.5 py-2.5 whitespace-nowrap ${
                                    cellIdx > 0
                                      ? 'text-right font-mono tabular-nums text-slate-900 dark:text-slate-100'
                                      : 'text-left font-medium text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Expandable Verified Formula Breakdown */}
                  {entry.result.steps.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => toggleSteps(entry.id)}
                        aria-expanded={isStepsOpen}
                        className="min-h-[36px] text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded"
                      >
                        {isStepsOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {isStepsOpen ? 'Hide' : 'Show'} step-by-step calculation ({entry.result.steps.length})
                      </button>

                      {isStepsOpen && (
                        <ol className="mt-2 space-y-2 border-l-2 border-teal-200 dark:border-teal-900 pl-3.5">
                          {entry.result.steps.map((s, sIdx) => (
                            <li
                              key={sIdx}
                              className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs"
                            >
                              <div>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {s.label}
                                </span>
                                {s.formula && (
                                  <span className="block sm:inline sm:ml-2 font-mono text-slate-500 dark:text-slate-400">
                                    {s.formula}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                                {s.result}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
