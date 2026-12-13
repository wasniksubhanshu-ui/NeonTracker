import React, { useMemo, useState } from 'react';
import {
  Download,
  FileUp,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatCurrency,
  TRANSACTION_CATEGORIES,
  type CurrencyCode,
  type Transaction,
} from '../types/finance';

interface TransactionsViewProps {
  transactions: Transaction[];
  currency: CurrencyCode;
  isLoading: boolean;
  isCategorizing: boolean;
  onAddNew: () => void;
  onOpenImport: () => void;
  onAutoCategorizeAll: (items: Transaction[]) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
}

type TypeFilter = 'all' | 'expense' | 'income' | 'recurring';

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  currency,
  isLoading,
  isCategorizing,
  onAddNew,
  onOpenImport,
  onAutoCategorizeAll,
  onEdit,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter === 'expense' && tx.type !== 'expense') return false;
      if (typeFilter === 'income' && tx.type !== 'income') return false;
      if (typeFilter === 'recurring' && !tx.isRecurring) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (q) {
        const hay = `${tx.merchant} ${tx.description} ${tx.category} ${tx.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter, categoryFilter]);

  const totalFilteredExpenses = useMemo(
    () => filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    [filtered]
  );

  const exportCsv = () => {
    const headers = ['Date', 'Merchant', 'Category', 'Type', 'Amount', 'Recurring', 'Notes'];
    const rows = filtered.map((t) => [
      t.date,
      `"${t.merchant.replace(/"/g, '""')}"`,
      t.category,
      t.type,
      t.amount.toFixed(2),
      t.isRecurring ? 'Yes' : 'No',
      `"${t.description.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neontracker-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search input */}
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="ledger-search" className="sr-only">
              Search transactions
            </label>
            <input
              id="ledger-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, merchant, notes, or category..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <FileUp className="w-4 h-4" aria-hidden="true" />
              Upload Excel / CSV
            </button>

            <button
              type="button"
              onClick={() => onAutoCategorizeAll(filtered.slice(0, 30))}
              disabled={isCategorizing || filtered.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs sm:text-sm font-medium rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 hover:bg-teal-100/70 dark:hover:bg-teal-950/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {isCategorizing ? 'Classifying...' : 'AI Re-Categorize'}
            </button>

            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div
            role="group"
            aria-label="Filter transactions by type"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl overflow-x-auto max-w-full"
          >
            {(
              [
                ['all', 'All'],
                ['expense', 'Expenses'],
                ['income', 'Income'],
                ['recurring', 'Recurring'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTypeFilter(key)}
                aria-pressed={typeFilter === key}
                className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 ${
                  typeFilter === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <label htmlFor="category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
            >
              <option value="all">All categories</option>
              {TRANSACTION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
              {filtered.length} shown · {formatCurrency(totalFilteredExpenses, currency)} out
            </span>
          </div>
        </div>
      </div>

      {/* Content: Loading / Empty / Data */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-5 space-y-3" aria-busy="true" aria-label="Loading transactions">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {transactions.length === 0 ? 'No uploaded data yet' : 'No matching entries'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
              {transactions.length === 0
                ? 'Upload your CSV or Excel file to load only the named entries from your sheet, or add a transaction manually.'
                : 'Try clearing your search query or switching category filters.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 transition-colors"
              >
                <FileUp className="w-4 h-4" aria-hidden="true" />
                Upload CSV / Excel
              </button>
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Manually
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Tabular Data Grid */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th scope="col" className="py-3.5 pl-6 pr-3">Date</th>
                    <th scope="col" className="py-3.5 px-3">Name / Merchant & Notes</th>
                    <th scope="col" className="py-3.5 px-3">Category & Classification</th>
                    <th scope="col" className="py-3.5 px-3 text-right">Amount</th>
                    <th scope="col" className="py-3.5 pl-3 pr-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filtered.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 pl-6 pr-3 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td className="py-3.5 px-3 max-w-xs">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.merchant}
                        </p>
                        {tx.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {tx.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="text-sm text-slate-800 dark:text-slate-200">
                          <span>{tx.category}</span>
                          {tx.isRecurring && (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {' '}· Recurring
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs mt-0.5">
                          {tx.aiCategorized
                            ? `ML ${Math.round(tx.aiConfidence * 100)}%${tx.aiReason ? ` · ${tx.aiReason}` : ''}`
                            : 'Manual category'}
                        </p>
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '−'}
                        {formatCurrency(tx.amount, currency)}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            aria-label={`Edit ${tx.merchant}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(tx.id)}
                            aria-label={`Delete ${tx.merchant}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-600"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Touch-Optimized List Rows */}
            <ul className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((tx) => (
                <li key={tx.id} className="p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onEdit(tx)}
                    className="flex-1 min-w-0 text-left py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-lg"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {tx.merchant}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                      <span>{tx.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{tx.date}</span>
                      {tx.isRecurring && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Recurring</span>
                        </>
                      )}
                    </p>
                    {tx.aiCategorized && tx.aiReason && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        ML {Math.round(tx.aiConfidence * 100)}% · {tx.aiReason}
                      </p>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        tx.type === 'income'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '−'}
                      {formatCurrency(tx.amount, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDelete(tx.id)}
                      aria-label={`Delete ${tx.merchant}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-600"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};
