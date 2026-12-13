import React, { useState } from 'react';
import { FileSpreadsheet, Layers, Plus, Trash2 } from 'lucide-react';
import {
  ALL_DATASETS_ID,
  formatCompactCurrency,
  type CurrencyCode,
  type DatasetSummary,
} from '../types/finance';

interface DatasetSwitcherProps {
  datasets: DatasetSummary[];
  activeDatasetId: string;
  totalRows: number;
  currency: CurrencyCode;
  onSelectDataset: (datasetId: string) => void;
  onDeleteDataset: (datasetId: string) => Promise<void>;
  onUploadAnother: () => void;
}

export const DatasetSwitcher: React.FC<DatasetSwitcherProps> = ({
  datasets,
  activeDatasetId,
  totalRows,
  currency,
  onSelectDataset,
  onDeleteDataset,
  onUploadAnother,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (datasets.length === 0) return null;

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteDataset(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <section
      aria-label="Uploaded CSV and Excel datasets"
      className="mb-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
            Data Files
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            · {datasets.length} {datasets.length === 1 ? 'file' : 'files'} ({totalRows} rows)
          </span>
        </div>

        <button
          type="button"
          onClick={onUploadAnother}
          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-teal-700 dark:text-teal-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add Another CSV / Excel
        </button>
      </div>

      {/* Switchable File Strip */}
      <div
        role="tablist"
        aria-label="Switch active CSV or Excel dataset"
        className="flex flex-wrap items-center gap-2"
      >
        {datasets.length > 1 && (
          <button
            type="button"
            role="tab"
            aria-selected={activeDatasetId === ALL_DATASETS_ID}
            onClick={() => {
              setConfirmDeleteId(null);
              onSelectDataset(ALL_DATASETS_ID);
            }}
            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 border transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
              activeDatasetId === ALL_DATASETS_ID
                ? 'bg-teal-700 border-teal-700 text-white'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>All Files</span>
            <span
              className={`font-mono tabular-nums text-[11px] ${
                activeDatasetId === ALL_DATASETS_ID
                  ? 'text-teal-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {totalRows}
            </span>
          </button>
        )}

        {datasets.map((ds) => {
          const isActive = activeDatasetId === ds.id;
          const isConfirming = confirmDeleteId === ds.id;
          const isDeleting = deletingId === ds.id;

          if (isConfirming) {
            return (
              <div
                key={ds.id}
                className="min-h-[42px] px-3 py-1.5 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 inline-flex items-center gap-2 text-xs"
              >
                <span className="text-red-800 dark:text-red-300 font-medium truncate max-w-[140px]">
                  Remove {ds.name}?
                </span>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmDelete(ds.id)}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-50"
                >
                  {isDeleting ? 'Removing...' : 'Remove'}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteId(null)}
                  className="min-h-[30px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium"
                >
                  Cancel
                </button>
              </div>
            );
          }

          return (
            <div
              key={ds.id}
              className={`inline-flex items-center rounded-xl border transition-colors ${
                isActive
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                title={`${ds.name} — ${ds.count} entries (${formatCompactCurrency(ds.totalExpenses, currency)} spent)`}
                onClick={() => {
                  setConfirmDeleteId(null);
                  onSelectDataset(ds.id);
                }}
                className="min-h-[42px] pl-3.5 pr-2 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-2 rounded-l-xl focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-500"
              >
                <span className="truncate max-w-[160px] sm:max-w-[220px]">{ds.name}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] shrink-0 ${
                    isActive ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {ds.count} · {formatCompactCurrency(ds.totalExpenses, currency)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmDeleteId(ds.id)}
                aria-label={`Remove ${ds.name}`}
                title={`Remove ${ds.name}`}
                className={`min-h-[42px] min-w-[36px] pr-2.5 pl-1 inline-flex items-center justify-center rounded-r-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-500 ${
                  isActive
                    ? 'text-teal-100 hover:text-white'
                    : 'text-slate-400 hover:text-red-600 dark:hover:text-red-400'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
