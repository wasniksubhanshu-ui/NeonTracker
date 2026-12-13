import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  isValidCurrencyCode,
  MANUAL_DATASET_ID,
  MANUAL_DATASET_NAME,
  TRANSACTION_CATEGORIES,
  type Budget,
  type CurrencyCode,
  type ExpenseCategory,
  type SpendingInsight,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
  type UserProfile,
} from '../types/finance';

function clampNumber(value: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

function safeCategory(cat: string): TransactionCategory {
  return (TRANSACTION_CATEGORIES as readonly string[]).includes(cat)
    ? (cat as TransactionCategory)
    : 'Other';
}

function safeExpenseCategory(cat: string): ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(cat)
    ? (cat as ExpenseCategory)
    : 'Other';
}

function safeCurrency(cur: string): CurrencyCode {
  const upper = cur.trim().toUpperCase();
  return isValidCurrencyCode(upper) ? upper : 'USD';
}

function safeDate(dateStr: string): string {
  if (BLUEPRINT_LIMITS.DATE_PATTERN.test(dateStr)) return dateStr;
  return new Date().toISOString().slice(0, 10);
}

function safeDatasetId(id?: string): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.length >= 1 && BLUEPRINT_LIMITS.ID_PATTERN.test(cleaned)
    ? cleaned
    : MANUAL_DATASET_ID;
}

function safeDatasetName(name?: string): string {
  const cleaned = String(name || '').trim().slice(0, BLUEPRINT_LIMITS.DATASET_NAME_MAX);
  return cleaned.length >= 1 ? cleaned : MANUAL_DATASET_NAME;
}

export function createDatasetId(): string {
  return makeDocId('file');
}

function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        userId: user.uid,
        displayName: String(data.displayName || user.displayName || 'Account Holder').slice(
          0,
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ),
        email: String(data.email || user.email || ''),
        monthlyIncome: Number(data.monthlyIncome) || 0,
        currency: safeCurrency(String(data.currency || 'USD')),
        seededSampleData: Boolean(data.seededSampleData),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Account Holder')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
    const email = (user.email || 'user@example.com').trim().slice(0, 120);

    const profilePayload = {
      userId: user.uid,
      displayName: displayName || 'Account Holder',
      email,
      monthlyIncome: 0,
      currency: 'USD' as CurrencyCode,
      seededSampleData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, profilePayload);

    return {
      userId: user.uid,
      displayName: profilePayload.displayName,
      email: profilePayload.email,
      monthlyIncome: profilePayload.monthlyIncome,
      currency: profilePayload.currency,
      seededSampleData: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileSettings(
  userId: string,
  updates: { displayName: string; monthlyIncome: number; currency: CurrencyCode }
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: updates.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Account Holder',
      monthlyIncome: clampNumber(updates.monthlyIncome, 0, BLUEPRINT_LIMITS.AMOUNT_MAX),
      currency: safeCurrency(updates.currency),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeTransactions(
  userId: string,
  onData: (items: Transaction[]) => void
): () => void {
  const path = `users/${userId}/transactions`;
  const q = query(
    collection(db, path),
    where('userId', '==', userId),
    orderBy('date', 'desc'),
    limit(1000)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Transaction[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || userId),
          merchant: String(data.merchant || ''),
          description: String(data.description || ''),
          amount: Number(data.amount) || 0,
          type: data.type === 'income' ? 'income' : 'expense',
          category: safeCategory(String(data.category || 'Other')),
          date: String(data.date || ''),
          isRecurring: Boolean(data.isRecurring),
          aiCategorized: Boolean(data.aiCategorized),
          aiConfidence: Number(data.aiConfidence) || 0,
          aiReason: String(data.aiReason || ''),
          datasetId: safeDatasetId(data.datasetId ? String(data.datasetId) : undefined),
          datasetName: safeDatasetName(data.datasetName ? String(data.datasetName) : undefined),
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeBudgets(
  userId: string,
  onData: (items: Budget[]) => void
): () => void {
  const path = `users/${userId}/budgets`;
  const q = query(collection(db, path), where('userId', '==', userId), limit(30));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Budget[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || userId),
          category: safeExpenseCategory(String(data.category || 'Other')),
          monthlyLimit: Number(data.monthlyLimit) || 0,
          source: data.source === 'ai_recommended' ? 'ai_recommended' : 'manual',
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeInsights(
  userId: string,
  onData: (items: SpendingInsight[]) => void
): () => void {
  const path = `users/${userId}/insights`;
  const q = query(
    collection(db, path),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(5)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SpendingInsight[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : new Date().toISOString();
        return {
          id: d.id,
          userId: String(data.userId || userId),
          summary: String(data.summary || ''),
          savingsPotential: Number(data.savingsPotential) || 0,
          patterns: Array.isArray(data.patterns) ? data.patterns : [],
          anomalies: Array.isArray(data.anomalies) ? data.anomalies : [],
          recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
          transactionCount: Number(data.transactionCount) || 0,
          createdAtIso: ts,
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export interface TransactionDraft {
  merchant: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  date: string;
  isRecurring: boolean;
  aiCategorized: boolean;
  aiConfidence: number;
  aiReason: string;
  datasetId?: string;
  datasetName?: string;
}

export async function createTransactionDoc(userId: string, draft: TransactionDraft): Promise<string> {
  const id = makeDocId('tx');
  const path = `users/${userId}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'transactions', id), {
      userId,
      merchant: draft.merchant.trim().slice(0, BLUEPRINT_LIMITS.MERCHANT_MAX),
      description: draft.description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
      amount: clampNumber(draft.amount, 0.01, BLUEPRINT_LIMITS.AMOUNT_MAX),
      type: draft.type === 'income' ? 'income' : 'expense',
      category: safeCategory(draft.category),
      date: safeDate(draft.date),
      isRecurring: Boolean(draft.isRecurring),
      aiCategorized: Boolean(draft.aiCategorized),
      aiConfidence: clampNumber(draft.aiConfidence, 0, 1),
      aiReason: draft.aiReason.trim().slice(0, BLUEPRINT_LIMITS.AI_REASON_MAX),
      datasetId: safeDatasetId(draft.datasetId),
      datasetName: safeDatasetName(draft.datasetName),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createTransactionsBatch(
  userId: string,
  drafts: TransactionDraft[],
  replaceExistingIds?: string[]
): Promise<Transaction[]> {
  const path = `users/${userId}/transactions`;
  const created: Transaction[] = [];
  try {
    const deleteIds = replaceExistingIds ? [...replaceExistingIds] : [];
    const CHUNK = 400;

    // Delete existing documents in chunks if replacing
    for (let i = 0; i < deleteIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const id of deleteIds.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'users', userId, 'transactions', id));
      }
      await batch.commit();
    }

    // Create new documents in chunks
    for (let i = 0; i < drafts.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const draft of drafts.slice(i, i + CHUNK)) {
        const id = makeDocId('tx');
        const sanitized = {
          userId,
          merchant: draft.merchant.trim().slice(0, BLUEPRINT_LIMITS.MERCHANT_MAX),
          description: draft.description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
          amount: clampNumber(draft.amount, 0.01, BLUEPRINT_LIMITS.AMOUNT_MAX),
          type: (draft.type === 'income' ? 'income' : 'expense') as TransactionType,
          category: safeCategory(draft.category),
          date: safeDate(draft.date),
          isRecurring: Boolean(draft.isRecurring),
          aiCategorized: Boolean(draft.aiCategorized),
          aiConfidence: clampNumber(draft.aiConfidence, 0, 1),
          aiReason: draft.aiReason.trim().slice(0, BLUEPRINT_LIMITS.AI_REASON_MAX),
          datasetId: safeDatasetId(draft.datasetId),
          datasetName: safeDatasetName(draft.datasetName),
        };
        batch.set(doc(db, 'users', userId, 'transactions', id), {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created.push({ ...sanitized, id });
      }
      await batch.commit();
    }

    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTransactionsBatch(
  userId: string,
  transactionIds: string[]
): Promise<void> {
  const path = `users/${userId}/transactions`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < transactionIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const id of transactionIds.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'users', userId, 'transactions', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTransactionDoc(
  userId: string,
  transactionId: string,
  draft: TransactionDraft
): Promise<void> {
  const path = `users/${userId}/transactions/${transactionId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'transactions', transactionId), {
      merchant: draft.merchant.trim().slice(0, BLUEPRINT_LIMITS.MERCHANT_MAX),
      description: draft.description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
      amount: clampNumber(draft.amount, 0.01, BLUEPRINT_LIMITS.AMOUNT_MAX),
      type: draft.type === 'income' ? 'income' : 'expense',
      category: safeCategory(draft.category),
      date: safeDate(draft.date),
      isRecurring: Boolean(draft.isRecurring),
      aiCategorized: Boolean(draft.aiCategorized),
      aiConfidence: clampNumber(draft.aiConfidence, 0, 1),
      aiReason: draft.aiReason.trim().slice(0, BLUEPRINT_LIMITS.AI_REASON_MAX),
      ...(draft.datasetId ? { datasetId: safeDatasetId(draft.datasetId) } : {}),
      ...(draft.datasetName ? { datasetName: safeDatasetName(draft.datasetName) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recategorizeTransactionsBatch(
  userId: string,
  updates: Array<{
    id: string;
    category: TransactionCategory;
    isRecurring: boolean;
    aiConfidence: number;
    aiReason: string;
  }>
): Promise<void> {
  const path = `users/${userId}/transactions`;
  try {
    const batch = writeBatch(db);
    for (const item of updates) {
      const ref = doc(db, 'users', userId, 'transactions', item.id);
      batch.update(ref, {
        category: safeCategory(item.category),
        isRecurring: Boolean(item.isRecurring),
        aiCategorized: true,
        aiConfidence: clampNumber(item.aiConfidence, 0, 1),
        aiReason: item.aiReason.trim().slice(0, BLUEPRINT_LIMITS.AI_REASON_MAX),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionDoc(userId: string, transactionId: string): Promise<void> {
  const path = `users/${userId}/transactions/${transactionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'transactions', transactionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertBudgetDoc(
  userId: string,
  category: ExpenseCategory,
  monthlyLimit: number,
  source: 'manual' | 'ai_recommended'
): Promise<void> {
  const safeCat = safeExpenseCategory(category);
  const budgetId = `budget_${safeCat.toLowerCase()}`;
  const path = `users/${userId}/budgets/${budgetId}`;
  const ref = doc(db, 'users', userId, 'budgets', budgetId);
  try {
    const existing = await getDoc(ref);
    const limitVal = clampNumber(monthlyLimit, 1, BLUEPRINT_LIMITS.AMOUNT_MAX);
    if (existing.exists()) {
      await updateDoc(ref, {
        monthlyLimit: limitVal,
        source,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        category: safeCat,
        monthlyLimit: limitVal,
        source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBudgetDoc(userId: string, budgetId: string): Promise<void> {
  const path = `users/${userId}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSpendingInsightDoc(
  userId: string,
  insight: Omit<SpendingInsight, 'id' | 'userId' | 'createdAtIso'>
): Promise<string> {
  const id = makeDocId('insight');
  const path = `users/${userId}/insights/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'insights', id), {
      userId,
      summary: insight.summary.trim().slice(0, BLUEPRINT_LIMITS.SUMMARY_MAX) || 'Analysis complete.',
      savingsPotential: clampNumber(insight.savingsPotential, 0, BLUEPRINT_LIMITS.AMOUNT_MAX),
      patterns: insight.patterns.slice(0, 10),
      anomalies: insight.anomalies.slice(0, 10),
      recommendations: insight.recommendations.slice(0, 14),
      transactionCount: Math.max(0, Math.min(100000, Math.round(insight.transactionCount))),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
