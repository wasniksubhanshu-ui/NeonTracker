import * as XLSX from 'xlsx';
import {
  BLUEPRINT_LIMITS,
  TRANSACTION_CATEGORIES,
  type TransactionCategory,
  type TransactionType,
} from '../types/finance';
import type { ParsedReceiptTransaction } from './aiApi';

export interface SheetTableData {
  name: string;
  headers: string[];
  rows: Record<string, unknown>[];
  totalRawRows: number;
}

export interface ColumnMapping {
  dateCol: string;
  merchantCol: string;
  descriptionCol: string;
  amountCol: string;
  debitCol: string;
  creditCol: string;
  typeCol: string;
  categoryCol: string;
}

export interface ExtractedExcelResult {
  transactions: Array<ParsedReceiptTransaction & { needsAiCategorization: boolean }>;
  totalExpenses: number;
  totalIncome: number;
  skippedRowCount: number;
  dateRange: { start: string; end: string } | null;
}

const VALID_CATEGORY_MAP = new Map<string, TransactionCategory>(
  TRANSACTION_CATEGORIES.map((c) => [c.toLowerCase(), c])
);

const CATEGORY_ALIASES: Record<string, TransactionCategory> = {
  rent: 'Housing',
  mortgage: 'Housing',
  home: 'Housing',
  food: 'Groceries',
  grocery: 'Groceries',
  supermarket: 'Groceries',
  restaurant: 'Dining',
  restaurants: 'Dining',
  coffee: 'Dining',
  cafe: 'Dining',
  'food & drink': 'Dining',
  'food & dining': 'Dining',
  gas: 'Transport',
  fuel: 'Transport',
  transit: 'Transport',
  auto: 'Transport',
  uber: 'Transport',
  bills: 'Utilities',
  'bills & utilities': 'Utilities',
  internet: 'Utilities',
  electric: 'Utilities',
  health: 'Healthcare',
  medical: 'Healthcare',
  pharmacy: 'Healthcare',
  fitness: 'Healthcare',
  movies: 'Entertainment',
  games: 'Entertainment',
  retail: 'Shopping',
  clothing: 'Shopping',
  amazon: 'Shopping',
  subscription: 'Subscriptions',
  streaming: 'Subscriptions',
  software: 'Subscriptions',
  flights: 'Travel',
  hotel: 'Travel',
  tuition: 'Education',
  books: 'Education',
  salary: 'Income',
  payroll: 'Income',
  deposit: 'Income',
  transfer: 'Savings',
  investment: 'Savings',
  misc: 'Other',
  miscellaneous: 'Other',
  general: 'Other',
};

function matchKnownCategory(raw: string): TransactionCategory | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (VALID_CATEGORY_MAP.has(cleaned)) return VALID_CATEGORY_MAP.get(cleaned)!;
  if (CATEGORY_ALIASES[cleaned]) return CATEGORY_ALIASES[cleaned];
  for (const [alias, target] of Object.entries(CATEGORY_ALIASES)) {
    if (cleaned.includes(alias)) return target;
  }
  return null;
}

function normalizeHeader(h: unknown, fallbackIndex: number): string {
  const str = String(h ?? '').trim();
  return str || `Column ${fallbackIndex + 1}`;
}

function scoreHeaderRow(cells: unknown[]): number {
  const keywords = [
    'date',
    'time',
    'name',
    'person',
    'full name',
    'client',
    'customer',
    'employee',
    'member',
    'merchant',
    'description',
    'payee',
    'vendor',
    'narration',
    'particular',
    'details',
    'memo',
    'item',
    'amount',
    'debit',
    'credit',
    'withdrawal',
    'deposit',
    'cost',
    'price',
    'total',
    'value',
    'category',
    'type',
  ];
  let score = 0;
  let nonEmptyStrings = 0;
  for (const cell of cells) {
    if (typeof cell === 'string' && cell.trim().length > 0) {
      nonEmptyStrings++;
      const lower = cell.trim().toLowerCase();
      if (keywords.some((k) => lower.includes(k))) {
        score += 3;
      }
    }
  }
  return nonEmptyStrings >= 2 ? score + Math.min(nonEmptyStrings, 5) : 0;
}

export async function parseExcelFile(file: File): Promise<SheetTableData[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: true,
  });

  const sheets: SheetTableData[] = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (matrix.length === 0) continue;

    // Detect best header row within first 10 rows
    let headerRowIdx = 0;
    let bestScore = -1;
    const scanLimit = Math.min(matrix.length, 10);
    for (let i = 0; i < scanLimit; i++) {
      const s = scoreHeaderRow(matrix[i] || []);
      if (s > bestScore) {
        bestScore = s;
        headerRowIdx = i;
      }
    }

    const rawHeaders = matrix[headerRowIdx] || [];
    const seen = new Map<string, number>();
    const headers = rawHeaders.map((cell, idx) => {
      const base = normalizeHeader(cell, idx);
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return count === 0 ? base : `${base} (${count + 1})`;
    });

    const dataRows: Record<string, unknown>[] = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r];
      if (!Array.isArray(rowArr)) continue;
      const hasAnyValue = rowArr.some((v) => String(v ?? '').trim() !== '');
      if (!hasAnyValue) continue;

      const obj: Record<string, unknown> = {};
      headers.forEach((h, colIdx) => {
        obj[h] = rowArr[colIdx] ?? '';
      });
      dataRows.push(obj);
    }

    if (dataRows.length > 0) {
      sheets.push({
        name: sheetName,
        headers,
        rows: dataRows,
        totalRawRows: dataRows.length,
      });
    }
  }

  return sheets;
}

export function autoDetectColumns(headers: string[]): ColumnMapping {
  const findCol = (patterns: RegExp[], exclude: string[] = []): string => {
    for (const pat of patterns) {
      const match = headers.find(
        (h) => !exclude.includes(h) && pat.test(h.toLowerCase())
      );
      if (match) return match;
    }
    return '';
  };

  const dateCol = findCol([
    /^date$/,
    /transaction\s*date/,
    /post(ed)?\s*date/,
    /booking\s*date/,
    /date/,
    /day/,
  ]);

  const merchantCol = findCol(
    [
      /^full\s*name$/,
      /^name$/,
      /^person(\s*name)?$/,
      /^(customer|client|employee|member|user|recipient|sender)(\s*name)?$/,
      /^merchant$/,
      /^payee$/,
      /^vendor$/,
      /name|person|customer|client|employee|merchant|payee|vendor|store|shop|title|item/,
      /description|particulars|narration|details|memo|transaction/,
    ],
    [dateCol]
  );

  const descriptionCol = findCol(
    [/^notes?$/, /^memo$/, /description|notes?|memo|details|narration|remarks|comment/],
    [dateCol, merchantCol]
  );

  const debitCol = findCol(
    [/^debit/, /withdrawal/, /outflow/, /expense\s*amount/, /paid\s*out/, /spent/],
    [dateCol, merchantCol, descriptionCol]
  );

  const creditCol = findCol(
    [/^credit/, /deposit/, /inflow/, /income\s*amount/, /paid\s*in/, /received/],
    [dateCol, merchantCol, descriptionCol, debitCol]
  );

  const amountCol =
    debitCol || creditCol
      ? ''
      : findCol(
          [/^amount$/, /amount/, /total/, /value/, /price/, /cost/, /usd|eur|gbp|inr|\$/],
          [dateCol, merchantCol, descriptionCol]
        );

  const typeCol = findCol(
    [/^type$/, /dr\/?cr/, /direction/, /transaction\s*type/, /flow/, /kind/],
    [dateCol, merchantCol, descriptionCol, amountCol, debitCol, creditCol]
  );

  const categoryCol = findCol(
    [/^category$/, /category|group|bucket|tag|class/],
    [dateCol, merchantCol, descriptionCol, amountCol, debitCol, creditCol, typeCol]
  );

  return {
    dateCol,
    merchantCol,
    descriptionCol,
    amountCol,
    debitCol,
    creditCol,
    typeCol,
    categoryCol,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseExcelDate(raw: unknown, fallbackDate: string): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (y >= 1990 && y <= 2100) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y >= 1990 && parsed.y <= 2100) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const str = String(raw ?? '').trim();
  if (!str) return fallbackDate;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // MM/DD/YYYY or DD/MM/YYYY or MM-DD-YYYY
  const slashMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    // If first > 12, it must be DD/MM/YYYY
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // Fallback native Date parse (e.g., "Dec 11, 2026" or "11 Dec 2026")
  const d = new Date(str);
  if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 1990 && d.getFullYear() <= 2100) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  return fallbackDate;
}

function parseMonetaryNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;

  // Accounting parentheses e.g. "(125.40)" -> -125.40
  const isParenNegative = /^\(.*\)$/.test(str);
  const cleaned = str
    .replace(/[(),\s$€£₹¥₩₱฿₫₦₴₪₺₽₡₲₵₸₼₾﷼]/g, '')
    .replace(/^(Rs\.?|R\$|S\$|HK\$|NT\$|NZ\$|A\$|C\$|US\$|KSh|Rp|RM|zł|kr|CHF|DKK|NOK|SEK|[A-Z]{3})/i, '')
    .replace(/(CR|DR|[A-Z]{3})$/i, '');

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return isParenNegative ? -Math.abs(num) : num;
}

function looksLikeIncomeText(text: string): boolean {
  return /\b(salary|payroll|direct deposit|paycheck|dividend|interest earned|refund|reimbursement|freelance payout|client payment|bonus|income)\b/i.test(
    text
  );
}

function isSummaryOrTotalRow(merchant: string): boolean {
  return /^(total|subtotal|grand total|balance|opening balance|closing balance|summary)$/i.test(
    merchant.trim()
  );
}

export function extractTransactionsFromSheet(
  sheet: SheetTableData,
  mapping: ColumnMapping
): ExtractedExcelResult {
  const today = new Date().toISOString().slice(0, 10);
  const results: Array<ParsedReceiptTransaction & { needsAiCategorization: boolean }> = [];
  let skippedRowCount = 0;

  // Check whether single-amount column uses mixed positive/negative signs (standard bank export)
  let hasNegativeAmounts = false;
  let hasPositiveAmounts = false;
  if (mapping.amountCol) {
    for (const row of sheet.rows) {
      const val = parseMonetaryNumber(row[mapping.amountCol]);
      if (val !== null) {
        if (val < 0) hasNegativeAmounts = true;
        if (val > 0) hasPositiveAmounts = true;
      }
    }
  }
  const usesSignedConvention = hasNegativeAmounts && hasPositiveAmounts;

  for (const row of sheet.rows.slice(0, 250)) {
    // Strictly require a real name in the mapped Name / Merchant column; never fabricate or include unnamed rows
    if (!mapping.merchantCol) {
      skippedRowCount++;
      continue;
    }
    const rawMerchant = String(row[mapping.merchantCol] ?? '').trim();
    const rawDesc = mapping.descriptionCol ? String(row[mapping.descriptionCol] ?? '').trim() : '';
    const merchant = rawMerchant.slice(0, BLUEPRINT_LIMITS.MERCHANT_MAX);

    if (
      !merchant ||
      /^[-–—./\s]+$/.test(merchant) ||
      /^(n\/a|na|null|none|unknown|undefined|-)$/i.test(merchant) ||
      isSummaryOrTotalRow(merchant)
    ) {
      skippedRowCount++;
      continue;
    }

    let amount = 0;
    let type: TransactionType = 'expense';

    const rawType = mapping.typeCol ? String(row[mapping.typeCol] ?? '').trim().toLowerCase() : '';
    const rawCat = mapping.categoryCol ? String(row[mapping.categoryCol] ?? '').trim() : '';

    if (mapping.debitCol || mapping.creditCol) {
      const debitVal = mapping.debitCol ? parseMonetaryNumber(row[mapping.debitCol]) : null;
      const creditVal = mapping.creditCol ? parseMonetaryNumber(row[mapping.creditCol]) : null;
      if (debitVal !== null && Math.abs(debitVal) > 0) {
        amount = Math.abs(debitVal);
        type = 'expense';
      } else if (creditVal !== null && Math.abs(creditVal) > 0) {
        amount = Math.abs(creditVal);
        type = 'income';
      } else {
        skippedRowCount++;
        continue;
      }
    } else if (mapping.amountCol) {
      const rawAmountCell = row[mapping.amountCol];
      const val = parseMonetaryNumber(rawAmountCell);
      if (val === null || val === 0) {
        skippedRowCount++;
        continue;
      }
      amount = Math.abs(val);

      if (rawType) {
        if (/^(income|credit|cr|deposit|inflow|\+)$/.test(rawType) || rawType.includes('credit') || rawType.includes('income')) {
          type = 'income';
        } else {
          type = 'expense';
        }
      } else if (/\bCR\b/i.test(String(rawAmountCell ?? ''))) {
        type = 'income';
      } else if (/\bDR\b/i.test(String(rawAmountCell ?? ''))) {
        type = 'expense';
      } else if (usesSignedConvention) {
        type = val > 0 ? 'income' : 'expense';
      } else if (rawCat.toLowerCase() === 'income' || looksLikeIncomeText(`${merchant} ${rawDesc}`)) {
        type = 'income';
      } else {
        type = 'expense';
      }
    } else {
      skippedRowCount++;
      continue;
    }

    if (amount <= 0 || amount > BLUEPRINT_LIMITS.AMOUNT_MAX) {
      skippedRowCount++;
      continue;
    }

    const roundedAmount = Math.round(amount * 100) / 100;
    const date = mapping.dateCol
      ? parseExcelDate(row[mapping.dateCol], today)
      : today;

    const matchedCategory = matchKnownCategory(rawCat);
    const finalCategory: TransactionCategory =
      type === 'income'
        ? 'Income'
        : matchedCategory || 'Other';

    const needsAiCategorization = type === 'expense' && !matchedCategory;

    results.push({
      merchant,
      description: (rawDesc && rawDesc !== merchant ? rawDesc : '').slice(
        0,
        BLUEPRINT_LIMITS.DESCRIPTION_MAX
      ),
      amount: roundedAmount,
      type,
      category: finalCategory,
      date,
      isRecurring: /\b(netflix|spotify|hulu|rent|mortgage|electric|internet|insurance|subscription|gym|icloud|payroll|salary)\b/i.test(
        `${merchant} ${rawDesc}`
      ),
      aiCategorized: false,
      aiConfidence: matchedCategory ? 1 : 0,
      aiReason: matchedCategory ? 'Matched from spreadsheet category column.' : '',
      needsAiCategorization,
    });
  }

  results.sort((a, b) => b.date.localeCompare(a.date));

  const totalExpenses = Math.round(
    results.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0) * 100
  ) / 100;
  const totalIncome = Math.round(
    results.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0) * 100
  ) / 100;

  const dateRange =
    results.length > 0
      ? {
          start: results[results.length - 1].date,
          end: results[0].date,
        }
      : null;

  return {
    transactions: results,
    totalExpenses,
    totalIncome,
    skippedRowCount,
    dateRange,
  };
}

export function downloadBlankExcelTemplate(): void {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Date', 'Name', 'Description', 'Amount', 'Type', 'Category'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Expenses');
  XLSX.writeFile(wb, 'neontracker-blank-template.xlsx');
}
