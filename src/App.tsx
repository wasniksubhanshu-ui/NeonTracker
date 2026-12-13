import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileSpreadsheet,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Moon,
  PieChart as PieChartIcon,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  createDatasetId,
  createTransactionDoc,
  createTransactionsBatch,
  deleteBudgetDoc,
  deleteTransactionDoc,
  deleteTransactionsBatch,
  ensureUserProfile,
  recategorizeTransactionsBatch,
  saveSpendingInsightDoc,
  subscribeBudgets,
  subscribeInsights,
  subscribeTransactions,
  updateTransactionDoc,
  updateUserProfileSettings,
  upsertBudgetDoc,
  type TransactionDraft,
} from './lib/financeStore';
import {
  analyzeSpendingAI,
  categorizeTransactionsAI,
  type AnalysisQuantitativeMetrics,
  type ParsedReceiptTransaction,
} from './lib/aiApi';
import {
  ALL_DATASETS_ID,
  MANUAL_DATASET_ID,
  MANUAL_DATASET_NAME,
  type ActiveTab,
  type Budget,
  type BudgetRecommendation,
  type CurrencyCode,
  type DatasetSummary,
  type ExpenseCategory,
  type SpendingInsight,
  type Transaction,
  type UserProfile,
} from './types/finance';
import { OverviewView } from './components/OverviewView';
import { TransactionsView } from './components/TransactionsView';
import { BudgetsView } from './components/BudgetsView';
import { InsightsView } from './components/InsightsView';
import { ExpenseModal } from './components/ExpenseModal';
import { SmartImportModal, type ImportOptions } from './components/SmartImportModal';
import { CurrencySelect } from './components/CurrencySelect';
import { DatasetSwitcher } from './components/DatasetSwitcher';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', mobileLabel: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', mobileLabel: 'Ledger', icon: ListOrdered },
  { id: 'budgets', label: 'Budgets', mobileLabel: 'Budgets', icon: PieChartIcon },
  { id: 'insights', label: 'AI Insights', mobileLabel: 'AI Coach', icon: Sparkles },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('clearledger_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  // Auth & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Cloud Firestore state (when signed in)
  const [cloudTransactions, setCloudTransactions] = useState<Transaction[]>([]);
  const [cloudBudgets, setCloudBudgets] = useState<Budget[]>([]);
  const [cloudInsights, setCloudInsights] = useState<SpendingInsight[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);

  // Local session state (starts completely empty — only user-uploaded CSV/Excel or manual entries appear)
  const [demoTransactions, setDemoTransactions] = useState<Transaction[]>([]);
  const [demoBudgets, setDemoBudgets] = useState<Budget[]>([]);
  const [demoIncome, setDemoIncome] = useState(0);
  const [demoCurrency, setDemoCurrency] = useState<CurrencyCode>(() => {
    if (typeof window === 'undefined') return 'USD';
    const saved = window.localStorage.getItem('clearledger_currency');
    return saved && /^[A-Z]{3}$/.test(saved) ? saved : 'USD';
  });

  // Multi-file dataset switching & per-file AI analysis cache
  const [activeDatasetId, setActiveDatasetId] = useState<string>(ALL_DATASETS_ID);
  const [insightsByDataset, setInsightsByDataset] = useState<Record<string, SpendingInsight>>({});
  const [metricsByDataset, setMetricsByDataset] = useState<Record<string, AnalysisQuantitativeMetrics>>({});

  // Modals & Interactive States
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCategorizing, setIsCategorizing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    window.localStorage.setItem('clearledger_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // Toast helper
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Firestore Subscriptions (only when authReady && user authenticated)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !user) {
      setProfile(null);
      setCloudTransactions([]);
      setCloudBudgets([]);
      setCloudInsights([]);
      setLoadingCloud(false);
      return;
    }

    let active = true;
    let unsubTx: (() => void) | undefined;
    let unsubBudgets: (() => void) | undefined;
    let unsubInsights: (() => void) | undefined;

    setLoadingCloud(true);
    ensureUserProfile(user)
      .then((userProfile) => {
        if (!active) return;
        setProfile(userProfile);

        unsubTx = subscribeTransactions(uid, (items) => {
          setCloudTransactions(items);
          setLoadingCloud(false);
        });
        unsubBudgets = subscribeBudgets(uid, (items) => {
          setCloudBudgets(items);
        });
        unsubInsights = subscribeInsights(uid, (items) => {
          setCloudInsights(items);
        });
      })
      .catch((err) => {
        console.error('Failed to initialize user profile:', err);
        setLoadingCloud(false);
      });

    return () => {
      active = false;
      unsubTx?.();
      unsubBudgets?.();
      unsubInsights?.();
    };
  }, [authReady, uid, user]);

  // Active data source (Firestore when signed in, local uploaded data when signed out)
  const allTransactions = user ? cloudTransactions : demoTransactions;
  const budgets = user ? cloudBudgets : demoBudgets;
  const monthlyIncome = user ? (profile?.monthlyIncome ?? 0) : demoIncome;
  const currency: CurrencyCode = user ? (profile?.currency ?? 'USD') : demoCurrency;

  // Derive distinct uploaded CSV/Excel files & datasets from transactions
  const datasets = useMemo<DatasetSummary[]>(() => {
    const map = new Map<string, DatasetSummary>();
    for (const tx of allTransactions) {
      const dsId = tx.datasetId || MANUAL_DATASET_ID;
      const dsName = tx.datasetName || MANUAL_DATASET_NAME;
      const existing = map.get(dsId);
      if (existing) {
        existing.count += 1;
        if (tx.type === 'expense') {
          existing.totalExpenses = Math.round((existing.totalExpenses + tx.amount) * 100) / 100;
        } else {
          existing.totalIncome = Math.round((existing.totalIncome + tx.amount) * 100) / 100;
        }
      } else {
        map.set(dsId, {
          id: dsId,
          name: dsName,
          count: 1,
          totalExpenses: tx.type === 'expense' ? Math.round(tx.amount * 100) / 100 : 0,
          totalIncome: tx.type === 'income' ? Math.round(tx.amount * 100) / 100 : 0,
        });
      }
    }
    return Array.from(map.values());
  }, [allTransactions]);

  // Keep activeDatasetId valid if datasets change (e.g. after sign-in or deletion)
  const effectiveDatasetId = useMemo(() => {
    if (datasets.length === 0) return ALL_DATASETS_ID;
    if (activeDatasetId === ALL_DATASETS_ID) {
      return datasets.length === 1 ? datasets[0].id : ALL_DATASETS_ID;
    }
    return datasets.some((d) => d.id === activeDatasetId)
      ? activeDatasetId
      : datasets.length === 1
      ? datasets[0].id
      : ALL_DATASETS_ID;
  }, [activeDatasetId, datasets]);

  // Transactions filtered to the currently selected CSV/Excel file (or all files combined)
  const transactions = useMemo(() => {
    if (effectiveDatasetId === ALL_DATASETS_ID) return allTransactions;
    return allTransactions.filter((t) => (t.datasetId || MANUAL_DATASET_ID) === effectiveDatasetId);
  }, [allTransactions, effectiveDatasetId]);

  const latestInsight = useMemo<SpendingInsight | null>(() => {
    if (insightsByDataset[effectiveDatasetId]) {
      return insightsByDataset[effectiveDatasetId];
    }
    if (user && effectiveDatasetId === ALL_DATASETS_ID) {
      return cloudInsights[0] ?? null;
    }
    return null;
  }, [insightsByDataset, effectiveDatasetId, user, cloudInsights]);

  const analysisMetrics = metricsByDataset[effectiveDatasetId] ?? null;

  // Auth Handlers
  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google. Your ledger is synced to the cloud.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Unable to sign in right now. Please try again.');
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setActiveDatasetId(ALL_DATASETS_ID);
      showToast('Signed out. Upload a CSV or Excel file to analyze locally.');
    } catch {
      showToast('Could not sign out.');
    }
  };

  // Transaction CRUD
  const handleSaveTransaction = async (draft: TransactionDraft, editingId?: string) => {
    const activeDs = datasets.find((d) => d.id === effectiveDatasetId);
    const existingTx = editingId
      ? allTransactions.find((t) => t.id === editingId)
      : undefined;

    const targetDatasetId =
      existingTx?.datasetId ||
      (effectiveDatasetId !== ALL_DATASETS_ID && activeDs ? activeDs.id : MANUAL_DATASET_ID);
    const targetDatasetName =
      existingTx?.datasetName ||
      (effectiveDatasetId !== ALL_DATASETS_ID && activeDs ? activeDs.name : MANUAL_DATASET_NAME);

    const enrichedDraft: TransactionDraft = {
      ...draft,
      datasetId: targetDatasetId,
      datasetName: targetDatasetName,
    };

    if (user) {
      if (editingId) {
        await updateTransactionDoc(user.uid, editingId, enrichedDraft);
        showToast('Transaction updated.');
      } else {
        await createTransactionDoc(user.uid, enrichedDraft);
        showToast('Transaction added.');
      }
    } else {
      if (editingId) {
        setDemoTransactions((prev) =>
          prev
            .map((t) =>
              t.id === editingId
                ? {
                    ...enrichedDraft,
                    id: editingId,
                    userId: 'demo',
                    datasetId: targetDatasetId,
                    datasetName: targetDatasetName,
                  }
                : t
            )
            .sort((a, b) => b.date.localeCompare(a.date))
        );
        showToast('Transaction updated.');
      } else {
        const newTx: Transaction = {
          ...enrichedDraft,
          id: `demo_tx_${Date.now()}`,
          userId: 'demo',
          datasetId: targetDatasetId,
          datasetName: targetDatasetName,
        };
        setDemoTransactions((prev) =>
          [newTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
        if (datasets.length === 0) {
          setActiveDatasetId(targetDatasetId);
        }
        showToast('Transaction added.');
      }
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    if (user) {
      await deleteTransactionDoc(user.uid, id);
      showToast('Transaction removed.');
    } else {
      setDemoTransactions((prev) => prev.filter((t) => t.id !== id));
      showToast('Transaction removed.');
    }
  };

  const handleDeleteDataset = async (datasetId: string) => {
    const targetDs = datasets.find((d) => d.id === datasetId);
    const targetIds = allTransactions
      .filter((t) => (t.datasetId || MANUAL_DATASET_ID) === datasetId)
      .map((t) => t.id);

    if (targetIds.length === 0) return;

    if (user) {
      await deleteTransactionsBatch(user.uid, targetIds);
    } else {
      const idSet = new Set(targetIds);
      setDemoTransactions((prev) => prev.filter((t) => !idSet.has(t.id)));
    }

    setInsightsByDataset((prev) => {
      const next = { ...prev };
      delete next[datasetId];
      return next;
    });
    setMetricsByDataset((prev) => {
      const next = { ...prev };
      delete next[datasetId];
      return next;
    });

    if (activeDatasetId === datasetId) {
      const remaining = datasets.filter((d) => d.id !== datasetId);
      setActiveDatasetId(remaining.length > 0 ? remaining[0].id : ALL_DATASETS_ID);
    }

    showToast(`Removed ${targetDs?.name || 'file'} (${targetIds.length} entries).`);
  };

  // Smart Excel / CSV Multi-File Import with Automatic Dataset Switching & Analysis
  const handleImportParsed = async (
    items: ParsedReceiptTransaction[],
    options: ImportOptions
  ) => {
    const newDatasetId = createDatasetId();
    const newDatasetName = options.datasetName.trim().slice(0, 100) || 'Uploaded File';

    const taggedDrafts: TransactionDraft[] = items.map((item) => ({
      ...item,
      datasetId: newDatasetId,
      datasetName: newDatasetName,
    }));

    let importedRows: Transaction[];

    if (user) {
      const replaceIds = options.replaceExisting
        ? cloudTransactions.map((t) => t.id)
        : undefined;
      importedRows = await createTransactionsBatch(user.uid, taggedDrafts, replaceIds);
      showToast(
        options.replaceExisting
          ? `Replaced data with "${newDatasetName}" (${items.length} entries).`
          : `Added "${newDatasetName}" (${items.length} entries). Switch files anytime.`
      );
    } else {
      importedRows = taggedDrafts.map((item, idx) => ({
        ...item,
        id: `demo_imp_${Date.now()}_${idx}`,
        userId: 'demo',
        datasetId: newDatasetId,
        datasetName: newDatasetName,
      }));
      setDemoTransactions((prev) =>
        (options.replaceExisting ? importedRows : [...importedRows, ...prev]).sort((a, b) =>
          b.date.localeCompare(a.date)
        )
      );
      showToast(
        options.replaceExisting
          ? `Loaded "${newDatasetName}" (${items.length} entries).`
          : `Added "${newDatasetName}" (${items.length} entries). Switch files anytime.`
      );
    }

    if (options.replaceExisting) {
      setInsightsByDataset({});
      setMetricsByDataset({});
    }

    // Automatically switch active view to the newly uploaded CSV/Excel file
    setActiveDatasetId(newDatasetId);

    if (options.runAnalysisAfterImport && importedRows.length > 0) {
      await runAnalysisForTransactions(importedRows, newDatasetId);
      setActiveTab('insights');
    }
  };

  // Batch AI Re-Categorization
  const handleAutoCategorizeAll = async (items: Transaction[]) => {
    if (items.length === 0) return;
    setIsCategorizing(true);
    try {
      const results = await categorizeTransactionsAI(
        items.map((t) => ({
          id: t.id,
          merchant: t.merchant,
          description: t.description,
          amount: t.amount,
          type: t.type,
          date: t.date,
        }))
      );
      const byId = new Map(results.map((r) => [r.id, r]));

      if (user) {
        const batchUpdates = items
          .map((tx) => {
            const res = byId.get(tx.id);
            if (!res) return null;
            return {
              id: tx.id,
              category: res.category,
              isRecurring: res.isRecurring,
              aiConfidence: res.confidence,
              aiReason: res.reason,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (batchUpdates.length > 0) {
          await recategorizeTransactionsBatch(user.uid, batchUpdates);
          showToast(`ML categorized ${batchUpdates.length} transactions.`);
        }
      } else {
        setDemoTransactions((prev) =>
          prev.map((tx) => {
            const res = byId.get(tx.id);
            if (!res) return tx;
            return {
              ...tx,
              category: res.category,
              isRecurring: res.isRecurring,
              aiCategorized: true,
              aiConfidence: res.confidence,
              aiReason: res.reason,
            };
          })
        );
        showToast(`ML categorized ${results.length} transactions.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI categorization failed.');
    } finally {
      setIsCategorizing(false);
    }
  };

  // Budgets & Profile Settings
  const handleSaveProfileSettings = async (newIncome: number, newCurrency: CurrencyCode) => {
    if (user && profile) {
      await updateUserProfileSettings(user.uid, {
        displayName: profile.displayName,
        monthlyIncome: newIncome,
        currency: newCurrency,
      });
      setProfile((prev) =>
        prev ? { ...prev, monthlyIncome: newIncome, currency: newCurrency } : prev
      );
      showToast('Income baseline and currency saved.');
    } else {
      setDemoIncome(newIncome);
      setDemoCurrency(newCurrency);
      window.localStorage.setItem('clearledger_currency', newCurrency);
      showToast('Income baseline and currency updated.');
    }
  };

  const handleQuickCurrencyChange = async (newCurrency: CurrencyCode) => {
    if (user && profile) {
      setProfile((prev) => (prev ? { ...prev, currency: newCurrency } : prev));
      await updateUserProfileSettings(user.uid, {
        displayName: profile.displayName,
        monthlyIncome: profile.monthlyIncome,
        currency: newCurrency,
      });
      showToast(`Currency set to ${newCurrency}.`);
    } else {
      setDemoCurrency(newCurrency);
      window.localStorage.setItem('clearledger_currency', newCurrency);
      showToast(`Currency set to ${newCurrency}.`);
    }
  };

  const handleUpsertBudget = async (
    category: ExpenseCategory,
    monthlyLimit: number,
    source: 'manual' | 'ai_recommended'
  ) => {
    if (user) {
      await upsertBudgetDoc(user.uid, category, monthlyLimit, source);
      showToast(`Saved ${category} monthly target.`);
    } else {
      setDemoBudgets((prev) => {
        const exists = prev.some((b) => b.category === category);
        if (exists) {
          return prev.map((b) =>
            b.category === category ? { ...b, monthlyLimit, source } : b
          );
        }
        return [
          ...prev,
          {
            id: `demo_budget_${category.toLowerCase()}`,
            userId: 'demo',
            category,
            monthlyLimit,
            source,
          },
        ];
      });
      showToast(`Saved ${category} monthly target.`);
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    if (user) {
      await deleteBudgetDoc(user.uid, budgetId);
      showToast('Budget target removed.');
    } else {
      setDemoBudgets((prev) => prev.filter((b) => b.id !== budgetId));
      showToast('Budget target removed.');
    }
  };

  // Real AI Pattern Analysis & Budget Recommendations (accepts explicit list to avoid stale state after Excel upload)
  const runAnalysisForTransactions = async (
    targetTransactions: Transaction[],
    datasetKey: string = effectiveDatasetId
  ) => {
    if (targetTransactions.length === 0) {
      setAnalysisError('Add or upload at least one transaction before running analysis.');
      return;
    }
    setAnalysisError(null);
    setIsAnalyzing(true);
    try {
      const result = await analyzeSpendingAI({
        transactions: targetTransactions,
        budgets,
        monthlyIncome,
        currency,
      });

      const insightObj: SpendingInsight = {
        id: `insight_${Date.now()}`,
        userId: user ? user.uid : 'demo',
        summary: result.summary,
        savingsPotential: result.savingsPotential,
        patterns: result.patterns,
        anomalies: result.anomalies,
        recommendations: result.recommendations,
        transactionCount: result.transactionCount,
        createdAtIso: new Date().toISOString(),
      };

      setInsightsByDataset((prev) => ({ ...prev, [datasetKey]: insightObj }));
      if (result.metrics) {
        const m = result.metrics;
        setMetricsByDataset((prev) => ({ ...prev, [datasetKey]: m }));
      }

      if (user) {
        await saveSpendingInsightDoc(user.uid, {
          summary: result.summary,
          savingsPotential: result.savingsPotential,
          patterns: result.patterns,
          anomalies: result.anomalies,
          recommendations: result.recommendations,
          transactionCount: result.transactionCount,
        });
      }
      showToast(`AI spending analysis completed for ${result.transactionCount} transactions.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete AI analysis.';
      setAnalysisError(msg);
      showToast(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRunAnalysis = async () => {
    await runAnalysisForTransactions(transactions, effectiveDatasetId);
  };

  const handleApplyRecommendation = async (rec: BudgetRecommendation) => {
    await handleUpsertBudget(rec.category, rec.recommendedBudget, 'ai_recommended');
  };

  const handleApplyAllRecommendations = async (recs: BudgetRecommendation[]) => {
    for (const rec of recs) {
      await handleUpsertBudget(rec.category, rec.recommendedBudget, 'ai_recommended');
    }
    showToast(`Applied ${recs.length} AI budget targets.`);
  };

  const pageTitle = useMemo(() => {
    switch (activeTab) {
      case 'overview':
        return 'Financial Overview';
      case 'transactions':
        return 'Transaction Ledger';
      case 'budgets':
        return 'Monthly Budgets';
      case 'insights':
        return 'AI Insights & Advisor';
    }
  }, [activeTab]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Skip Link for Keyboard / Screen Reader Accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-teal-700 focus:text-white focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800"
      >
        <div className="h-16 px-6 flex items-center border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-md"
          >
            NeonTracker
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Currency, Theme & Account */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div>
            <label
              htmlFor="sidebar-currency-select"
              className="block px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Currency
            </label>
            <CurrencySelect
              id="sidebar-currency-select"
              value={currency}
              onChange={(code) => void handleQuickCurrencyChange(code)}
              ariaLabel="Change application currency"
              className="w-full min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          >
            <span>{isDark ? 'Dark appearance' : 'Light appearance'}</span>
            {isDark ? (
              <Sun className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-slate-500" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="px-2 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName || user.displayName || 'Account'}
              </p>
              <p className="px-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-2 w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              Sign In to Sync
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Non-Sticky Top Bar (keeps fixed mobile sticky chrome well under 15% cap) */}
      <header className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
        >
          NeonTracker
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <CurrencySelect
            id="mobile-currency-select"
            value={currency}
            compact
            onChange={(code) => void handleQuickCurrencyChange(code)}
            ariaLabel="Change currency"
            className="min-h-[44px] max-w-[92px] px-2 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600"
          />

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="min-h-[44px] px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            aria-label="Upload Excel or CSV file"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setExpenseModalOpen(true);
            }}
            className="min-h-[44px] px-3.5 text-xs font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Top Bar */}
        <header className="hidden lg:flex h-16 px-8 items-center justify-between gap-8 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="min-h-[40px] px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              Upload Excel
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setExpenseModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 text-sm font-medium rounded-xl bg-teal-700 text-white hover:bg-teal-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Expense
            </button>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main
          id="main-content"
          className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-40 lg:pb-24"
        >
          {/* Mobile Contextual Page Heading */}
          <div className="lg:hidden mb-4 flex items-baseline justify-between gap-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              {pageTitle}
            </h1>
          </div>

          {/* Multi-CSV / Excel File Switcher (visible across all tabs whenever files are loaded) */}
          <DatasetSwitcher
            datasets={datasets}
            activeDatasetId={effectiveDatasetId}
            totalRows={allTransactions.length}
            currency={currency}
            onSelectDataset={(id) => {
              setActiveDatasetId(id);
              setAnalysisError(null);
            }}
            onDeleteDataset={handleDeleteDataset}
            onUploadAnother={() => setImportModalOpen(true)}
          />

          {activeTab === 'overview' && (
            <OverviewView
              transactions={transactions}
              budgets={budgets}
              latestInsight={latestInsight}
              monthlyIncome={monthlyIncome}
              currency={currency}
              isAnalyzing={isAnalyzing}
              onRunAnalysis={handleRunAnalysis}
              onNavigate={setActiveTab}
              onOpenAddModal={() => {
                setEditingTx(null);
                setExpenseModalOpen(true);
              }}
              onOpenImport={() => setImportModalOpen(true)}
              onEditTransaction={(tx) => {
                setEditingTx(tx);
                setExpenseModalOpen(true);
              }}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              currency={currency}
              isLoading={Boolean(user && loadingCloud)}
              isCategorizing={isCategorizing}
              onAddNew={() => {
                setEditingTx(null);
                setExpenseModalOpen(true);
              }}
              onOpenImport={() => setImportModalOpen(true)}
              onAutoCategorizeAll={handleAutoCategorizeAll}
              onEdit={(tx) => {
                setEditingTx(tx);
                setExpenseModalOpen(true);
              }}
              onDelete={handleDeleteTransaction}
            />
          )}

          {activeTab === 'budgets' && (
            <BudgetsView
              transactions={transactions}
              budgets={budgets}
              monthlyIncome={monthlyIncome}
              currency={currency}
              onSaveProfileSettings={handleSaveProfileSettings}
              onUpsertBudget={handleUpsertBudget}
              onDeleteBudget={handleDeleteBudget}
            />
          )}

          {activeTab === 'insights' && (
            <InsightsView
              transactions={transactions}
              latestInsight={latestInsight}
              analysisMetrics={analysisMetrics}
              activeDatasetLabel={
                effectiveDatasetId === ALL_DATASETS_ID
                  ? 'All Files'
                  : datasets.find((d) => d.id === effectiveDatasetId)?.name
              }
              budgets={budgets}
              monthlyIncome={monthlyIncome}
              currency={currency}
              transactionCount={transactions.length}
              isAnalyzing={isAnalyzing}
              analysisError={analysisError}
              onRunAnalysis={handleRunAnalysis}
              onOpenImport={() => setImportModalOpen(true)}
              onApplyRecommendation={handleApplyRecommendation}
              onApplyAllRecommendations={handleApplyAllRecommendations}
            />
          )}

          {/* Extra bottom scroll clearance for fixed mobile/tablet navigation bar */}
          <div className="h-12 lg:h-4 pb-safe" aria-hidden="true" />
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Thumb Zone, 64px height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-600 ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] font-medium tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <ExpenseModal
        isOpen={expenseModalOpen}
        editingTransaction={editingTx}
        currency={currency}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveTransaction}
      />

      <SmartImportModal
        isOpen={importModalOpen}
        currency={currency}
        isPreviewMode={!user}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportParsed}
      />

      {/* Accessible Live Toast */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50"
      >
        {toastMessage && (
          <div className="pointer-events-auto max-w-sm px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-medium shadow-lg">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}
