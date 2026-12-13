import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  categorizeTransactionsAI,
  parseStatementAI,
  type ParsedReceiptTransaction,
} from '../lib/aiApi';
import {
  autoDetectColumns,
  downloadBlankExcelTemplate,
  extractTransactionsFromSheet,
  parseExcelFile,
  type ColumnMapping,
  type SheetTableData,
} from '../lib/excelParser';
import { formatCurrency, type CurrencyCode } from '../types/finance';

export interface ImportOptions {
  datasetName: string;
  replaceExisting: boolean;
  runAnalysisAfterImport: boolean;
}

interface SmartImportModalProps {
  isOpen: boolean;
  currency: CurrencyCode;
  isPreviewMode: boolean;
  onClose: () => void;
  onImport: (
    items: ParsedReceiptTransaction[],
    options: ImportOptions
  ) => Promise<void>;
}

type ImportMode = 'excel' | 'paste';

export const SmartImportModal: React.FC<SmartImportModalProps> = ({
  isOpen,
  currency,
  isPreviewMode,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<ImportMode>('excel');
  const [isDragging, setIsDragging] = useState(false);

  // Excel file state
  const [fileName, setFileName] = useState<string>('');
  const [sheets, setSheets] = useState<SheetTableData[]>([]);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({
    dateCol: '',
    merchantCol: '',
    descriptionCol: '',
    amountCol: '',
    debitCol: '',
    creditCol: '',
    typeCol: '',
    categoryCol: '',
  });
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [removedIndices, setRemovedIndices] = useState<Set<number>>(new Set());

  // Paste text state
  const [rawText, setRawText] = useState('');
  const [pastedParsed, setPastedParsed] = useState<ParsedReceiptTransaction[]>([]);
  const [isParsingText, setIsParsingText] = useState(false);

  // Shared import options & status
  const [datasetName, setDatasetName] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [autoCategorizeOnImport, setAutoCategorizeOnImport] = useState(true);
  const [runAnalysisAfterImport, setRunAnalysisAfterImport] = useState(true);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setReplaceExisting(false);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isPreviewMode, isImporting, onClose]);

  const activeSheet = sheets[selectedSheetIdx] || null;

  const excelExtracted = useMemo(() => {
    if (!activeSheet) return null;
    return extractTransactionsFromSheet(activeSheet, mapping);
  }, [activeSheet, mapping]);

  const excelActiveRows = useMemo(() => {
    if (!excelExtracted) return [];
    return excelExtracted.transactions.filter((_, idx) => !removedIndices.has(idx));
  }, [excelExtracted, removedIndices]);

  const activeSummary = useMemo(() => {
    const list = mode === 'excel' ? excelActiveRows : pastedParsed;
    const totalExpenses = list
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const totalIncome = list
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const uncategorizedCount =
      mode === 'excel'
        ? excelActiveRows.filter((t) => t.needsAiCategorization).length
        : 0;
    return {
      count: list.length,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      totalIncome: Math.round(totalIncome * 100) / 100,
      uncategorizedCount,
    };
  }, [mode, excelActiveRows, pastedParsed]);

  if (!isOpen) return null;

  const processSelectedFile = async (file: File) => {
    setErrorMsg(null);
    setRemovedIndices(new Set());
    try {
      const parsedSheets = await parseExcelFile(file);
      if (parsedSheets.length === 0) {
        setErrorMsg(
          'No transaction rows were found in that file. Make sure it has headers like Date, Merchant/Description, and Amount.'
        );
        return;
      }
      setFileName(file.name);
      setDatasetName(file.name.slice(0, 100));
      setSheets(parsedSheets);
      setSelectedSheetIdx(0);
      const detected = autoDetectColumns(parsedSheets[0].headers);
      setMapping(detected);
      // Open column mapper automatically if amount or merchant wasn't auto-detected
      if (!detected.merchantCol || (!detected.amountCol && !detected.debitCol && !detected.creditCol)) {
        setShowColumnMapper(true);
      } else {
        setShowColumnMapper(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not read spreadsheet: ${err.message}`
          : 'Could not read that file. Please select a valid .xlsx, .xls, or .csv file.'
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
    // Reset value so picking the same file again triggers onChange
    e.target.value = '';
  };

  const handleSheetChange = (idx: number) => {
    setSelectedSheetIdx(idx);
    setRemovedIndices(new Set());
    const nextSheet = sheets[idx];
    if (nextSheet) {
      setMapping(autoDetectColumns(nextSheet.headers));
      if (fileName) {
        setDatasetName(
          sheets.length > 1
            ? `${fileName} · ${nextSheet.name}`.slice(0, 100)
            : fileName.slice(0, 100)
        );
      }
    }
  };

  const handleParseText = async () => {
    if (!rawText.trim()) {
      setErrorMsg('Paste CSV rows, bank statement lines, or plain-English expenses first.');
      return;
    }
    setErrorMsg(null);
    setIsParsingText(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const items = await parseStatementAI(rawText, today);
      if (items.length === 0) {
        setErrorMsg('No recognizable transactions were found in the pasted text.');
      } else if (!datasetName.trim()) {
        setDatasetName(`Statement ${today}`);
      }
      setPastedParsed(items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse statement.');
    } finally {
      setIsParsingText(false);
    }
  };

  const handleConfirmImport = async () => {
    if (activeSummary.count === 0) return;
    setIsImporting(true);
    setErrorMsg(null);

    try {
      let finalItems: ParsedReceiptTransaction[];

      if (mode === 'excel') {
        const working = excelActiveRows.map((item) => ({ ...item }));
        const indicesToClassify = autoCategorizeOnImport
          ? working
              .map((item, idx) => (item.needsAiCategorization ? idx : -1))
              .filter((idx) => idx >= 0)
          : [];

        if (indicesToClassify.length > 0) {
          const CHUNK_SIZE = 40;
          const totalBatches = Math.ceil(indicesToClassify.length / CHUNK_SIZE);
          for (let b = 0; b < totalBatches; b++) {
            setProgressLabel(
              `Classifying spending categories with AI (batch ${b + 1} of ${totalBatches})...`
            );
            const sliceIndices = indicesToClassify.slice(
              b * CHUNK_SIZE,
              (b + 1) * CHUNK_SIZE
            );
            const payload = sliceIndices.map((idx) => ({
              id: String(idx),
              merchant: working[idx].merchant,
              description: working[idx].description,
              amount: working[idx].amount,
              type: working[idx].type,
              date: working[idx].date,
            }));

            const classified = await categorizeTransactionsAI(payload);
            const byId = new Map(classified.map((c) => [c.id, c]));
            for (const idx of sliceIndices) {
              const match = byId.get(String(idx));
              if (match) {
                working[idx] = {
                  ...working[idx],
                  category: match.category,
                  isRecurring: match.isRecurring,
                  aiCategorized: true,
                  aiConfidence: match.confidence,
                  aiReason: match.reason,
                  needsAiCategorization: false,
                };
              }
            }
          }
        }

        finalItems = working.map(({ needsAiCategorization: _ignored, ...rest }) => rest);
      } else {
        finalItems = pastedParsed;
      }

      setProgressLabel(
        runAnalysisAfterImport
          ? 'Saving ledger and generating verified AI spending analysis...'
          : 'Saving transactions...'
      );

      const resolvedDatasetName =
        datasetName.trim().slice(0, 100) ||
        fileName.trim().slice(0, 100) ||
        `Uploaded File ${new Date().toISOString().slice(0, 10)}`;

      await onImport(finalItems, {
        datasetName: resolvedDatasetName,
        replaceExisting,
        runAnalysisAfterImport,
      });

      // Reset modal state on success
      setFileName('');
      setDatasetName('');
      setSheets([]);
      setRemovedIndices(new Set());
      setRawText('');
      setPastedParsed([]);
      setProgressLabel(null);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import transactions.');
      setProgressLabel(null);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="smart-import-title"
        className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2
              id="smart-import-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Upload Excel Sheet or Statement
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Import .xlsx, .xls, or .csv from your device for exact ML categorization and analysis
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            aria-label="Close import dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="Import source"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'excel'}
              onClick={() => {
                setMode('excel');
                setErrorMsg(null);
              }}
              className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                mode === 'excel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
              Upload Excel / CSV
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'paste'}
              onClick={() => {
                setMode('paste');
                setErrorMsg(null);
              }}
              className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                mode === 'paste'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              Paste Statement Text
            </button>
          </div>

          {mode === 'excel' ? (
            <div className="space-y-4">
              {/* Hidden File Manager Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Choose Excel or CSV spreadsheet file"
              />

              {/* Dropzone & Mobile File Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void processSelectedFile(dropped);
                }}
                className={`rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50'
                }`}
              >
                <FileSpreadsheet
                  className="w-8 h-8 mx-auto text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {fileName ? fileName : 'Select an Excel or CSV file from your device'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Supports .xlsx, .xls, and .csv bank exports or personal expense sheets
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isImporting}
                    className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl bg-slate-900 dark:bg-teal-700 text-white hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors inline-flex items-center gap-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    {fileName ? 'Choose Another File' : 'Choose File from Device'}
                  </button>

                  <button
                    type="button"
                    onClick={downloadBlankExcelTemplate}
                    className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Blank .xlsx Template
                  </button>
                </div>
              </div>

              {/* Sheet Picker + Column Mapping Controls */}
              {activeSheet && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      {sheets.length > 1 && (
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor="excel-sheet-select"
                            className="text-xs font-medium text-slate-600 dark:text-slate-300"
                          >
                            Sheet:
                          </label>
                          <select
                            id="excel-sheet-select"
                            value={selectedSheetIdx}
                            onChange={(e) => handleSheetChange(Number(e.target.value))}
                            className="min-h-[40px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          >
                            {sheets.map((s, idx) => (
                              <option key={s.name} value={idx}>
                                {s.name} ({s.totalRawRows} rows)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        {activeSummary.count} rows · {formatCurrency(activeSummary.totalExpenses, currency)} out
                        {activeSummary.totalIncome > 0
                          ? ` · ${formatCurrency(activeSummary.totalIncome, currency)} in`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowColumnMapper((v) => !v)}
                      className="min-h-[40px] px-2.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      Column mapping
                      {showColumnMapper ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {showColumnMapper && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {(
                        [
                          ['merchantCol', 'Name / Merchant *'],
                          ['dateCol', 'Date'],
                          ['amountCol', 'Amount (single column)'],
                          ['categoryCol', 'Category (optional)'],
                          ['debitCol', 'Debit / Withdrawal (if split)'],
                          ['creditCol', 'Credit / Deposit (if split)'],
                          ['typeCol', 'Type (Expense/Income)'],
                          ['descriptionCol', 'Notes / Memo'],
                        ] as Array<[keyof ColumnMapping, string]>
                      ).map(([field, label]) => (
                        <div key={field}>
                          <label
                            htmlFor={`map-${field}`}
                            className="block text-slate-600 dark:text-slate-300 font-medium mb-1"
                          >
                            {label}
                          </label>
                          <select
                            id={`map-${field}`}
                            value={mapping[field]}
                            onChange={(e) => {
                              const val = e.target.value;
                              setMapping((prev) => ({ ...prev, [field]: val }));
                              setRemovedIndices(new Set());
                            }}
                            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Not mapped —</option>
                            {activeSheet.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}

                  {excelExtracted && excelExtracted.skippedRowCount > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Excluded {excelExtracted.skippedRowCount} unnamed, blank, or summary rows — only rows containing a name are imported.
                    </p>
                  )}
                </div>
              )}

              {/* Preview List for Excel */}
              {excelActiveRows.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                    {excelActiveRows.slice(0, 50).map((item, idx) => (
                      <li
                        key={`${item.merchant}-${item.date}-${idx}`}
                        className="p-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.merchant}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {item.needsAiCategorization
                              ? 'Pending AI category'
                              : item.category}{' '}
                            · <span className="font-mono tabular-nums">{item.date}</span>
                            {item.type === 'income' ? ' · Income' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono tabular-nums font-medium ${
                              item.type === 'income'
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.type === 'income' ? '+' : '−'}
                            {formatCurrency(item.amount, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              // Map visible index back to original excelExtracted index
                              const origIdx = excelExtracted?.transactions.indexOf(item) ?? -1;
                              if (origIdx >= 0) {
                                setRemovedIndices((prev) => new Set(prev).add(origIdx));
                              }
                            }}
                            aria-label={`Remove ${item.merchant}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {excelActiveRows.length > 50 && (
                    <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800">
                      Showing first 50 of {excelActiveRows.length} parsed transactions. All {excelActiveRows.length} rows will be imported and analyzed.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Paste Statement Text Tab */
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="raw-statement-input"
                    className="text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Bank CSV, Receipt Text, or Expense Notes
                  </label>
                </div>
                <textarea
                  id="raw-statement-input"
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste your own CSV rows or transaction notes containing a name and amount..."
                  className="w-full p-3.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleParseText}
                  disabled={isParsingText || !rawText.trim()}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl bg-slate-900 dark:bg-teal-700 text-white hover:bg-slate-800 dark:hover:bg-teal-600 disabled:opacity-50 inline-flex items-center gap-2 transition-colors"
                >
                  {isParsingText ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Extracting & Classifying...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Parse & Classify with AI
                    </>
                  )}
                </button>

                {pastedParsed.length > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {pastedParsed.length} ready to import
                  </span>
                )}
              </div>

              {pastedParsed.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                    {pastedParsed.map((item, idx) => (
                      <li
                        key={`${item.merchant}-${idx}`}
                        className="p-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.merchant}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {item.category} · {item.date}
                            {item.isRecurring ? ' · Recurring' : ''} · ML{' '}
                            {Math.round(item.aiConfidence * 100)}%
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {item.type === 'income' ? '+' : '−'}
                            {formatCurrency(item.amount, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPastedParsed((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove ${item.merchant}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Dataset Name & Import Options */}
          {activeSummary.count > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <label
                  htmlFor="import-dataset-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  File / Dataset Name (shown in the file switcher)
                </label>
                <input
                  id="import-dataset-name"
                  type="text"
                  maxLength={100}
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  placeholder="e.g. January_Expenses.csv"
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
                />
              </div>

              <div className="space-y-1.5">
                {mode === 'excel' && activeSummary.uncategorizedCount > 0 && (
                  <label className="flex items-center gap-3 min-h-[40px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoCategorizeOnImport}
                      onChange={(e) => setAutoCategorizeOnImport(e.target.checked)}
                      className="w-4 h-4 rounded-sm accent-teal-700"
                    />
                    <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      Auto-categorize {activeSummary.uncategorizedCount} uncategorized expenses with ML before saving
                    </span>
                  </label>
                )}

                <label className="flex items-center gap-3 min-h-[40px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={runAnalysisAfterImport}
                    onChange={(e) => setRunAnalysisAfterImport(e.target.checked)}
                    className="w-4 h-4 rounded-sm accent-teal-700"
                  />
                  <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                    Run exact AI spending analysis & budget recommendations for this file
                  </span>
                </label>

                <label className="flex items-center gap-3 min-h-[40px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="w-4 h-4 rounded-sm accent-teal-700"
                  />
                  <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                    Replace all previously uploaded files (leave unchecked to keep all files and switch between them)
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Live status / Error */}
          <div aria-live="polite">
            {progressLabel && (
              <p className="text-xs sm:text-sm text-teal-700 dark:text-teal-400 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>{progressLabel}</span>
              </p>
            )}
            {errorMsg && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Footer Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 pb-safe">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={activeSummary.count === 0 || isImporting}
              className="min-h-[44px] px-5 py-2 text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {isImporting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Processing...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  {runAnalysisAfterImport
                    ? `Import & Analyze (${activeSummary.count})`
                    : `Import ${activeSummary.count} Rows`}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
