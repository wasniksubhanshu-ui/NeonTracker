import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
  type Budget,
  type CurrencyCode,
  type ExpenseCategory,
  type Transaction,
} from '../types/finance';
import { CurrencySelect } from './CurrencySelect';

interface BudgetsViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  monthlyIncome: number;
  currency: CurrencyCode;
  onSaveProfileSettings: (monthlyIncome: number, currency: CurrencyCode) => Promise<void>;
  onUpsertBudget: (
    category: ExpenseCategory,
    monthlyLimit: number,
    source: 'manual' | 'ai_recommended'
  ) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  transactions,
  budgets,
  monthlyIncome,
  currency,
  onSaveProfileSettings,
  onUpsertBudget,
  onDeleteBudget,
}) => {
  const [incomeInput, setIncomeInput] = useState(String(monthlyIncome));
  const [currencyInput, setCurrencyInput] = useState<CurrencyCode>(currency);
  const [savingSettings, setSavingSettings] = useState(false);

  const [newCategory, setNewCategory] = useState<ExpenseCategory>('Groceries');
  const [newLimit, setNewLimit] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  // Keep incomeInput synced if profile loads asynchronously
  React.useEffect(() => {
    setIncomeInput(String(monthlyIncome));
    setCurrencyInput(currency);
  }, [monthlyIncome, currency]);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
    }
    return map;
  }, [transactions]);

  const totalBudgeted = useMemo(
    () => budgets.reduce((sum, b) => sum + b.monthlyLimit, 0),
    [budgets]
  );

  const totalSpentInBudgets = useMemo(
    () => budgets.reduce((sum, b) => sum + (spentByCategory.get(b.category) || 0), 0),
    [budgets, spentByCategory]
  );

  const availableCategories = useMemo(() => {
    const existing = new Set(budgets.map((b) => b.category));
    return EXPENSE_CATEGORIES.filter((c) => !existing.has(c));
  }, [budgets]);

  React.useEffect(() => {
    if (availableCategories.length > 0 && !availableCategories.includes(newCategory)) {
      setNewCategory(availableCategories[0]);
    }
  }, [availableCategories, newCategory]);

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(incomeInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSavingSettings(true);
    try {
      await onSaveProfileSettings(parsed, currencyInput);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(newLimit);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    await onUpsertBudget(newCategory, parsed, 'manual');
    setNewLimit('');
  };

  const handleSaveEdit = async (category: ExpenseCategory) => {
    const parsed = Number(editValue);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    await onUpsertBudget(category, parsed, 'manual');
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Income Baseline & Currency Bar */}
      <section
        aria-label="Income baseline and currency"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-50">
              Monthly Income Baseline
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Used by our ML advisor to calibrate realistic category caps and savings targets.
            </p>
          </div>

          <form
            onSubmit={handleSaveBaseline}
            className="flex flex-wrap sm:flex-nowrap items-end gap-3"
          >
            <div className="flex-1 sm:w-44">
              <label
                htmlFor="monthly-income-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Monthly Take-Home
              </label>
              <input
                id="monthly-income-input"
                type="number"
                min="0"
                max="10000000"
                step="10"
                value={incomeInput}
                onChange={(e) => setIncomeInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              />
            </div>

            <div className="w-full sm:w-56">
              <label
                htmlFor="currency-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Currency
              </label>
              <CurrencySelect
                id="currency-select"
                value={currencyInput}
                onChange={(code) => setCurrencyInput(code)}
                ariaLabel="Select monthly budget currency"
              />
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl bg-slate-900 dark:bg-teal-700 text-white hover:bg-slate-800 dark:hover:bg-teal-600 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {savingSettings ? 'Saving...' : 'Save Baseline'}
            </button>
          </form>
        </div>

        {/* Summary strip */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Allocated to Budgets</span>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(totalBudgeted, currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Spent Against Budgets</span>
            <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(totalSpentInBudgets, currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Unallocated Income</span>
            <p className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 mt-0.5">
              {formatCurrency(monthlyIncome - totalBudgeted, currency)}
            </p>
          </div>
        </div>
      </section>

      {/* Budget Cards Grid */}
      <section aria-label="Category monthly budgets" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {budgets.map((budget) => {
          const spent = spentByCategory.get(budget.category) || 0;
          const pct = budget.monthlyLimit > 0 ? Math.round((spent / budget.monthlyLimit) * 100) : 0;
          const remaining = budget.monthlyLimit - spent;
          const isOver = spent > budget.monthlyLimit;
          const isWarning = !isOver && pct >= 80;
          const isEditing = editingId === budget.id;

          return (
            <div
              key={budget.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    {budget.category}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                    {isOver ? (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                        <span className="text-red-700 dark:text-red-400 font-medium">Over budget</span>
                      </>
                    ) : isWarning ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                        <span className="text-amber-700 dark:text-amber-400 font-medium">Near limit</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                        <span className="text-teal-700 dark:text-teal-400 font-medium">On track</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{budget.source === 'ai_recommended' ? 'AI recommended' : 'Manual target'}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(budget.id);
                        setEditValue(String(budget.monthlyLimit));
                      }}
                      className="min-h-[40px] px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteBudget(budget.id)}
                    aria-label={`Delete ${budget.category} budget`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-600"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="flex items-center gap-2">
                  <label htmlFor={`edit-budget-${budget.id}`} className="sr-only">
                    Monthly limit for {budget.category}
                  </label>
                  <input
                    id={`edit-budget-${budget.id}`}
                    type="number"
                    min="1"
                    max="10000000"
                    step="5"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(budget.category)}
                    className="min-h-[44px] px-3.5 text-xs font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 inline-flex items-center gap-1"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="min-h-[44px] px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums text-sm">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(spent, currency)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      of {formatCurrency(budget.monthlyLimit, currency)} ({pct}%)
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-valuenow={Math.min(100, pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${budget.category} budget utilization ${pct}%`}
                    className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-transform duration-200 origin-left ${
                        isOver
                          ? 'bg-red-600 dark:bg-red-500'
                          : isWarning
                          ? 'bg-amber-500'
                          : 'bg-teal-600 dark:bg-teal-500'
                      }`}
                      style={{ transform: `scaleX(${Math.min(1, spent / Math.max(1, budget.monthlyLimit))})` }}
                    />
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {remaining >= 0
                      ? `${formatCurrency(remaining, currency)} remaining`
                      : `${formatCurrency(Math.abs(remaining), currency)} over limit`}
                  </p>
                </div>
              )}
            </div>
          );
        })}

        {/* Add New Category Budget */}
        {availableCategories.length > 0 && (
          <form
            onSubmit={handleAddBudget}
            className="bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Add Category Target
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Track monthly spending against a custom cap.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-budget-category"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Category
                </label>
                <select
                  id="new-budget-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="new-budget-limit"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Monthly Limit ({currency})
                </label>
                <input
                  id="new-budget-limit"
                  type="number"
                  required
                  min="1"
                  max="10000000"
                  step="5"
                  placeholder="300"
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create Budget
            </button>
          </form>
        )}
      </section>
    </div>
  );
};
