import React, { useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { categorizeTransactionsAI } from '../lib/aiApi';
import type { TransactionDraft } from '../lib/financeStore';
import {
  BLUEPRINT_LIMITS,
  TRANSACTION_CATEGORIES,
  type CurrencyCode,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
} from '../types/finance';

interface ExpenseModalProps {
  isOpen: boolean;
  editingTransaction: Transaction | null;
  currency: CurrencyCode;
  onClose: () => void;
  onSave: (draft: TransactionDraft, editingId?: string) => Promise<void>;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  editingTransaction,
  currency,
  onClose,
  onSave,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  const [merchant, setMerchant] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<TransactionCategory>('Groceries');
  const [date, setDate] = useState(today);
  const [isRecurring, setIsRecurring] = useState(false);
  const [aiCategorized, setAiCategorized] = useState(false);
  const [aiConfidence, setAiConfidence] = useState(0);
  const [aiReason, setAiReason] = useState('');

  const [isClassifying, setIsClassifying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (editingTransaction) {
      setMerchant(editingTransaction.merchant);
      setDescription(editingTransaction.description);
      setAmount(String(editingTransaction.amount));
      setType(editingTransaction.type);
      setCategory(editingTransaction.category);
      setDate(editingTransaction.date);
      setIsRecurring(editingTransaction.isRecurring);
      setAiCategorized(editingTransaction.aiCategorized);
      setAiConfidence(editingTransaction.aiConfidence);
      setAiReason(editingTransaction.aiReason);
    } else {
      setMerchant('');
      setDescription('');
      setAmount('');
      setType('expense');
      setCategory('Other');
      setDate(today);
      setIsRecurring(false);
      setAiCategorized(false);
      setAiConfidence(0);
      setAiReason('');
    }
  }, [isOpen, editingTransaction, today]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAutoCategorize = async () => {
    if (!merchant.trim()) {
      setErrorMsg('Enter a merchant or payee name first to classify with AI.');
      return;
    }
    setErrorMsg(null);
    setIsClassifying(true);
    try {
      const results = await categorizeTransactionsAI([
        {
          id: 'single',
          merchant: merchant.trim(),
          description: description.trim(),
          amount: Number(amount) || 0,
          type,
          date,
        },
      ]);
      const match = results[0];
      if (match) {
        setCategory(match.category);
        setIsRecurring(match.isRecurring);
        setAiCategorized(true);
        setAiConfidence(match.confidence);
        setAiReason(match.reason);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to classify transaction.');
    } finally {
      setIsClassifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!merchant.trim()) {
      setErrorMsg('Merchant name is required.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > BLUEPRINT_LIMITS.AMOUNT_MAX) {
      setErrorMsg('Enter a valid positive amount.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(date)) {
      setErrorMsg('Select a valid date.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSave(
        {
          merchant: merchant.trim().slice(0, BLUEPRINT_LIMITS.MERCHANT_MAX),
          description: description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
          amount: Math.round(numericAmount * 100) / 100,
          type,
          category,
          date,
          isRecurring,
          aiCategorized,
          aiConfidence,
          aiReason,
        },
        editingTransaction?.id
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-modal-title"
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Mobile bottom-sheet drag handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2
            id="expense-modal-title"
            className="text-lg font-semibold text-slate-900 dark:text-slate-50"
          >
            {editingTransaction ? 'Edit Transaction' : 'Add Transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Type Switch */}
          <div
            role="group"
            aria-label="Transaction direction"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
          >
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                onClick={() => {
                  setType(t);
                  if (t === 'income') setCategory('Income');
                  else if (category === 'Income') setCategory('Other');
                }}
                className={`min-h-[40px] text-sm font-medium rounded-lg transition-colors ${
                  type === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'expense' ? 'Expense' : 'Income'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="tx-merchant"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Name or Merchant
              </label>
              <input
                id="tx-merchant"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                placeholder="Enter person name, payee, or merchant"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="tx-amount"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Amount ({currency})
              </label>
              <input
                id="tx-amount"
                type="number"
                required
                min="0.01"
                max={BLUEPRINT_LIMITS.AMOUNT_MAX}
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="tx-notes"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Notes (optional)
              </label>
              <input
                id="tx-notes"
                type="text"
                maxLength={BLUEPRINT_LIMITS.DESCRIPTION_MAX}
                placeholder="e.g., Weekly produce and household staples"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tx-category"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Category
                </label>
                <button
                  type="button"
                  onClick={handleAutoCategorize}
                  disabled={isClassifying}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-50 py-1 px-1.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                >
                  {isClassifying ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {isClassifying ? 'Classifying...' : 'Auto-Categorize with AI'}
                </button>
              </div>
              <select
                id="tx-category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as TransactionCategory);
                  setAiCategorized(false);
                }}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              >
                {TRANSACTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {aiCategorized && aiReason && (
                <p className="mt-1.5 text-xs text-teal-700 dark:text-teal-400">
                  ML confidence {Math.round(aiConfidence * 100)}% · {aiReason}
                </p>
              )}
            </div>
          </div>

          <label className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="w-4 h-4 rounded-sm accent-teal-700"
            />
            <span className="text-sm text-slate-700 dark:text-slate-200">
              Recurring bill, subscription, or payroll schedule
            </span>
          </label>

          {errorMsg && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {errorMsg}
            </p>
          )}

          {/* Footer actions */}
          <div className="pt-2 flex items-center justify-end gap-3 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {isSaving ? 'Saving...' : editingTransaction ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
