import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  KeyRound,
  Mail,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, ApiError, type AutoTrackingOverviewResponse } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { formatINR, sanitizeCsvCell } from '../lib/calculations/finance.ts';
import {
  ALL_EXPENSE_CATEGORY_OPTIONS,
  SMART_TRANSACTION_CATEGORIES,
  type StatementPreviewItem,
  type Transaction,
} from '../lib/types.ts';

interface EditablePreviewRow extends StatementPreviewItem {
  include: boolean;
  selectedCategory: string;
  sendToReviewQueue: boolean;
}

const SAMPLE_BANK_CSV = [
  'Date,Narration,Debit,Credit,Reference',
  `${new Date().toISOString().slice(0, 10)},UPI/SWIGGY/ORDER88412,485.00,,UTR4120987712`,
  `${new Date().toISOString().slice(0, 10)},UPI/ZEPTO/GROCERIES,1240.00,,UTR4120987745`,
  `${new Date().toISOString().slice(0, 10)},NEFT/EMPLOYER PAYROLL SALARY,,85000.00,NEFT9981203`,
  `${new Date().toISOString().slice(0, 10)},POS/INDIANOIL FUEL STATION,1850.00,,POS772310`,
  `${new Date().toISOString().slice(0, 10)},UPI/NETFLIX SUBSCRIPTION,649.00,,UTR4120987790`,
].join('\n');

export function AutomaticTrackingPage() {
  const { user, ledgerVersion, bumpLedgerVersion, navigate } = useAuth();
  const [overview, setOverview] = useState<AutoTrackingOverviewResponse | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Search, Filter, Sort for ledger
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'expense' | 'income' | 'needs_review'>('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');

  // Android Companion Console
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [androidSender, setAndroidSender] = useState('HDFCBK');
  const [androidMsg, setAndroidMsg] = useState(
    'Rs. 640.00 debited from A/c **4219 via UPI to Zomato on ' +
      new Date().toISOString().slice(0, 10) +
      '. Ref No 429811045.'
  );
  const [ingestingAndroid, setIngestingAndroid] = useState(false);

  // AA Consent Options
  const [aaBankName, setAaBankName] = useState('HDFC Bank');
  const [aaAccountMask, setAaAccountMask] = useState('XX4219');
  const [aaDurationDays, setAaDurationDays] = useState(90);

  // CSV / PDF Statement Preview
  const [importFileName, setImportFileName] = useState<string>('');
  const [importFileType, setImportFileType] = useState<'csv' | 'pdf'>('csv');
  const [previewRows, setPreviewRows] = useState<EditablePreviewRow[]>([]);
  const [parsingStatement, setParsingStatement] = useState(false);
  const [confirmingImport, setConfirmingImport] = useState(false);

  // Review Queue category overrides
  const [reviewCategoryOverrides, setReviewCategoryOverrides] = useState<Record<string, string>>({});
  const [analyzingAi, setAnalyzingAi] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, txRes] = await Promise.all([
        api.getAutoTrackingOverview(),
        api.getTransactions(),
      ]);
      setOverview(ov);
      setTransactions(txRes.transactions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load automatic tracking data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, ledgerVersion]);

  const handleIssueAndroidToken = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.issueAndroidCompanionToken();
      setIssuedToken(res.companionToken);
      setNotice('Android companion sync token generated. Store it securely inside the companion app.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to issue companion token.');
    }
  };

  const handleSourceStatus = async (
    sourceType: 'android_companion' | 'account_aggregator' | 'email_oauth' | 'statement_import',
    status: 'connected' | 'paused' | 'disconnected'
  ) => {
    setError(null);
    setNotice(null);
    try {
      await api.updateSourceStatus(sourceType, status);
      if (status === 'disconnected' && sourceType === 'android_companion') {
        setIssuedToken(null);
      }
      setNotice(`Updated ${sourceType.replace('_', ' ')} status to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update source status.');
    }
  };

  const handleGrantConsent = async (
    sourceType: 'account_aggregator' | 'email_oauth',
    providerName: string
  ) => {
    setError(null);
    setNotice(null);
    try {
      await api.grantSourceConsent({
        sourceType,
        providerName,
        durationDays: aaDurationDays,
        selectedAccounts:
          sourceType === 'account_aggregator'
            ? [{ institutionName: aaBankName, accountMask: aaAccountMask, accountType: 'Savings' }]
            : undefined,
      });
      setNotice(`Read-only consent active for ${providerName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Consent authorization failed.');
    }
  };

  const handleIngestAndroid = async (customMessage?: string) => {
    setIngestingAndroid(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.ingestAndroidMessage({
        sender: androidSender.trim() || 'BANKALERT',
        messageText: customMessage ?? androidMsg,
        channel: 'sms_notification',
      });
      if (res.outcome === 'imported') {
        setNotice(
          `Transaction detected & categorized under ${res.transaction?.category}: ${res.transaction?.merchant} (${formatINR(res.transaction?.amount ?? 0)}).`
        );
      } else if (res.outcome === 'queued_for_review') {
        setNotice(
          `Transaction routed to Review Queue (${res.reason?.replace('_', ' ')}). Confirm below to publish to ledger.`
        );
      } else {
        setNotice(res.message || 'Duplicate transaction skipped safely.');
      }
      bumpLedgerVersion();
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process Android message.');
    } finally {
      setIngestingAndroid(false);
    }
  };

  const runStatementParse = async (fileName: string, fileType: 'csv' | 'pdf', content: string) => {
    setParsingStatement(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.parseStatement({
        fileName,
        fileType,
        contentBase64OrText: content,
        useAiClassification: true,
      });
      setImportFileName(fileName);
      setImportFileType(fileType);
      setPreviewRows(
        res.entries.map((entry) => ({
          ...entry,
          include: entry.duplicateStatus !== 'exact_duplicate',
          selectedCategory: entry.predictedCategory,
          sendToReviewQueue: entry.needsReview,
        }))
      );
      setNotice(
        `Parsed ${res.count} rows from ${fileName}. Review duplicates and category predictions before confirming import.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to parse statement file.');
    } finally {
      setParsingStatement(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.name.toLowerCase().endsWith('.pdf');
    const fileType: 'csv' | 'pdf' = isPdf ? 'pdf' : 'csv';

    if (isPdf) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const b64 = btoa(binary);
      await runStatementParse(file.name, 'pdf', b64);
    } else {
      const text = await file.text();
      await runStatementParse(file.name, 'csv', text);
    }
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    const selected = previewRows.filter((r) => r.include);
    if (selected.length === 0) {
      setError('Select at least one non-duplicate row to import.');
      return;
    }
    setConfirmingImport(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.confirmStatementImport({
        fileName: importFileName || 'statement.csv',
        fileType: importFileType,
        entries: selected.map((r) => ({
          title: r.title,
          merchant: r.merchant,
          amount: r.amount,
          transactionType: r.transactionType,
          transactionDate: r.transactionDate,
          paymentMethod: r.paymentMethod,
          externalRefId: r.externalRefId,
          category: r.selectedCategory,
          aiConfidence: r.aiConfidence,
          aiExplanation: r.aiExplanation,
          sendToReviewQueue: r.sendToReviewQueue,
        })),
      });
      setPreviewRows([]);
      setNotice(
        `Import complete: ${res.insertedCount} added to ledger, ${res.reviewCount} sent to Review Queue, ${res.duplicateCount} exact duplicates skipped.`
      );
      bumpLedgerVersion();
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Statement import failed.');
    } finally {
      setConfirmingImport(false);
    }
  };

  const handleResolveReview = async (id: string, action: 'approve' | 'reject', defaultCat: string) => {
    setError(null);
    setNotice(null);
    try {
      const category = reviewCategoryOverrides[id] || defaultCat;
      await api.resolveReviewItem(id, { action, category });
      setNotice(action === 'approve' ? `Approved and saved under ${category}.` : 'Queued item rejected.');
      bumpLedgerVersion();
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resolve review item.');
    }
  };

  const handleInlineCategoryChange = async (txId: string, nextCategory: string) => {
    setError(null);
    try {
      const res = await api.updateTransaction(txId, { category: nextCategory });
      setTransactions((prev) => prev.map((t) => (t.id === txId ? res.transaction : t)));
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update category.');
    }
  };

  const handleDeleteTx = async (txId: string) => {
    setError(null);
    try {
      await api.deleteTransaction(txId);
      setTransactions((prev) => prev.filter((t) => t.id !== txId));
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete transaction.');
    }
  };

  const handleRunAiCategorizer = async () => {
    setAnalyzingAi(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.analyzeTransactionsWithAi();
      setNotice(`Gemini AI analyzed and classified ${res.updatedCount} ledger transactions.`);
      bumpLedgerVersion();
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'AI categorization failed.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Date', 'Merchant', 'Title', 'Category', 'Type', 'Method', 'Source', 'Amount (INR)'];
    const rows = filteredTransactions.map((t) => [
      sanitizeCsvCell(t.transactionDate),
      sanitizeCsvCell(t.merchant || t.title),
      sanitizeCsvCell(t.title),
      sanitizeCsvCell(t.category),
      sanitizeCsvCell(t.transactionType),
      sanitizeCsvCell(t.paymentMethod || 'Manual'),
      sanitizeCsvCell(t.sourceType || 'manual'),
      sanitizeCsvCell(t.amount.toFixed(2)),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `artharise-auto-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = transactions.filter((t) => {
      if (filterMode === 'expense' && t.transactionType !== 'expense') return false;
      if (filterMode === 'income' && t.transactionType !== 'income') return false;
      if (filterMode === 'needs_review' && t.reviewStatus !== 'needs_review') return false;
      if (q) {
        const hay = `${t.title} ${t.merchant || ''} ${t.category} ${t.paymentMethod || ''} ${t.sourceType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      sortBy === 'amount'
        ? b.amount - a.amount
        : b.transactionDate.localeCompare(a.transactionDate)
    );
  }, [transactions, searchQuery, filterMode, sortBy]);

  const androidSource = overview?.sources.find((s) => s.sourceType === 'android_companion');
  const aaSource = overview?.sources.find((s) => s.sourceType === 'account_aggregator');
  const emailSource = overview?.sources.find((s) => s.sourceType === 'email_oauth');
  const connectedCount = overview?.sources.filter((s) => s.status === 'connected').length ?? 0;

  return (
    <AppShell
      title="Automatic Transaction Tracker"
      subtitle="Every Transaction. Automatically Understood. Connect authorized sources, import bank statements, and verify AI categorizations."
      actions={
        <button
          type="button"
          onClick={() => {
            void handleRunAiCategorizer();
          }}
          disabled={analyzingAi}
          className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>{analyzingAi ? 'Classifying...' : 'Run AI Categorizer'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-lg border border-[#0E7C66]/40 bg-[#0E7C66]/10 text-sm text-[#0E7C66] dark:text-[#6EE7B7]">
            {notice}
          </div>
        )}

        {user && !user.aiConsent && (
          <div className="bg-white dark:bg-[#14251D] border border-[#F2B632]/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold">AI Auto-Categorization Consent is Off</p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-0.5">
                Incoming transactions are queued for manual category confirmation until you enable AI consent in Privacy & Security.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/security')}
              className="px-3.5 py-2 min-h-[38px] rounded-lg bg-[#F2B632] text-[#10231C] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage AI Consent
            </button>
          </div>
        )}

        {/* 1. Sync Status KPIs */}
        <section aria-label="Transaction sync status" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Active Ingestion Channels</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#0E7C66] dark:text-[#6EE7B7] mt-1.5">
              {connectedCount} / {overview?.sources.length ?? 4}
            </p>
            <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-1">
              Statement upload active · {androidSource?.status || 'disconnected'} Android
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Pending Review Queue</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#E4572E] mt-1.5">
              {overview?.reviewQueue.length ?? 0}
            </p>
            <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-1">
              Low-confidence or possible duplicate entries
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">7-Day Confirmed Spend</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">
              {formatINR(overview?.summary.weeklySpend ?? 0)}
            </p>
            <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-1">
              Monthly: {formatINR(overview?.summary.monthlySpend ?? 0)}
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">AI Engine Status</p>
            <p className="text-lg font-semibold mt-1.5">
              {overview?.providerStatus.geminiAiConfigured ? 'Gemini Ready' : 'Key Required'}
            </p>
            <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-1">
              {overview?.summary.recurringDetected.length ?? 0} recurring merchants detected
            </p>
          </div>
        </section>

        {/* 2. Connected Sources & iOS Compatibility */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Android Companion Card */}
          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Smartphone className="w-5 h-5 text-[#0E7C66] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-semibold">Android Companion Bridge</h2>
                  <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 mt-0.5">
                    Status: <span className="font-semibold capitalize">{androidSource?.status || 'disconnected'}</span>
                    {androidSource?.lastSyncedAt ? ` · Last sync ${androidSource.lastSyncedAt.slice(0, 10)}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {androidSource?.status === 'connected' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSourceStatus('android_companion', 'paused');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-xs font-medium cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}
                {androidSource?.status === 'paused' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSourceStatus('android_companion', 'connected');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0E7C66] text-white text-xs font-medium cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                )}
                {androidSource && androidSource.status !== 'disconnected' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSourceStatus('android_companion', 'disconnected');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#E4572E] hover:bg-[#E4572E]/10 cursor-pointer"
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </div>

            <div className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75 space-y-1.5 border-y border-[#10231C]/10 dark:border-[#F3F6F2]/10 py-3">
              <p>
                <span className="font-semibold">Minimum Permission Rationale:</span> Uses NotificationListenerService only to extract bank & UPI payment amounts, merchants, and reference IDs.
              </p>
              <p>
                <span className="font-semibold text-[#0E7C66] dark:text-[#6EE7B7]">Strict Privacy Filter:</span> OTPs, UPI PINs, ATM PINs, CVVs, passwords, and personal messages are discarded locally and blocked by server validation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void handleIssueAndroidToken();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{androidSource?.status === 'connected' ? 'Rotate Sync Token' : 'Connect & Generate Sync Token'}</span>
              </button>
            </div>

            {issuedToken && (
              <div className="p-3 rounded-lg bg-[#F3F6F2] dark:bg-[#0B1712] border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-xs space-y-1">
                <p className="font-semibold">Scoped Companion Token (shown once):</p>
                <p className="font-mono break-all select-all">{issuedToken}</p>
              </div>
            )}

            {/* Companion Message Verifier Console */}
            <div className="pt-2 space-y-2.5">
              <p className="text-xs font-semibold">Test Bank / UPI Notification Extraction</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={androidSender}
                  onChange={(e) => setAndroidSender(e.target.value)}
                  aria-label="Alert sender ID"
                  placeholder="Sender (e.g. HDFCBK)"
                  className="px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs font-mono"
                />
                <input
                  type="text"
                  value={androidMsg}
                  onChange={(e) => setAndroidMsg(e.target.value)}
                  aria-label="Financial alert text"
                  placeholder="Paste bank/UPI alert text"
                  className="sm:col-span-3 px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={ingestingAndroid}
                  onClick={() => {
                    void handleIngestAndroid();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#0E7C66] text-[#0E7C66] dark:text-[#6EE7B7] text-xs font-semibold hover:bg-[#0E7C66]/10 cursor-pointer"
                >
                  {ingestingAndroid ? 'Processing...' : 'Ingest Alert Payload'}
                </button>
                <button
                  type="button"
                  disabled={ingestingAndroid}
                  onClick={() => {
                    void handleIngestAndroid('491820 is your OTP for Rs. 5,000 card txn. Do not share this code.');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#E4572E]/50 text-[#E4572E] text-xs font-semibold hover:bg-[#E4572E]/10 cursor-pointer"
                >
                  Verify OTP Safety Block
                </button>
              </div>
            </div>
          </div>

          {/* Account Aggregator + Email OAuth + iOS Compatibility */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#0E7C66] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-lg font-semibold">RBI Account Aggregator (FIU)</h2>
                    <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 mt-0.5">
                      {aaSource?.providerConfigured
                        ? `Provider configured · Status: ${aaSource.status}`
                        : 'Provider Not Configured (AA_FIU_BASE_URL & AA_FIU_CLIENT_ID required)'}
                    </p>
                  </div>
                </div>
                {aaSource?.status === 'connected' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleSourceStatus('account_aggregator', 'disconnected');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#E4572E] hover:bg-[#E4572E]/10 cursor-pointer"
                  >
                    Revoke Consent
                  </button>
                )}
              </div>

              <p className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75">
                Read-only regulated bank consent. ArthaRise never asks for bank netbanking passwords, debit PINs, UPI PINs, or OTPs, and never simulates a live bank link until a real FIU partner is configured.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={aaBankName}
                  onChange={(e) => setAaBankName(e.target.value)}
                  aria-label="Bank institution name"
                  className="px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                />
                <input
                  type="text"
                  value={aaAccountMask}
                  onChange={(e) => setAaAccountMask(e.target.value)}
                  aria-label="Account mask"
                  className="px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs font-mono"
                />
                <select
                  value={aaDurationDays}
                  onChange={(e) => setAaDurationDays(Number(e.target.value))}
                  aria-label="Consent duration"
                  className="px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                >
                  <option value={30}>30 days read-only</option>
                  <option value={90}>90 days read-only</option>
                  <option value={180}>180 days read-only</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    void handleGrantConsent('account_aggregator', `${aaBankName} FIU`);
                  }}
                  className="px-3.5 py-2 min-h-[38px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-xs font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 cursor-pointer"
                >
                  Authorize AA Read-Only Consent
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-[#0E7C66] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-base font-semibold">Read-Only Email OAuth & iPhone Compatibility</h2>
                    <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 mt-0.5">
                      {emailSource?.providerConfigured
                        ? `Gmail Read-Only OAuth ready · ${emailSource.status}`
                        : 'Email OAuth Not Configured (GOOGLE_OAUTH_CLIENT_ID required)'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleGrantConsent('email_oauth', 'Gmail Read-Only');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-xs font-semibold hover:bg-[#10231C]/5 cursor-pointer shrink-0"
                >
                  Connect Email
                </button>
              </div>

              <p className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                <span className="font-semibold">iPhone / iOS Users:</span> Apple iOS sandboxes SMS messages and third-party app notifications, so web apps cannot read iPhone SMS automatically. On iOS, use <span className="font-semibold">CSV/PDF Statement Upload</span> below, <span className="font-semibold">Account Aggregator bank sync</span>, or <span className="font-semibold">Read-Only Email Alert OAuth</span>.
              </p>
            </div>
          </div>
        </section>

        {/* 3. CSV / PDF Statement Upload & Interactive Preview */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-5 h-5 text-[#0E7C66] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-display text-lg font-semibold">CSV & PDF Bank Statement Import</h2>
                <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70 mt-0.5">
                  Extracts entries, detects duplicates, predicts smart categories, and asks you to confirm ambiguous rows before saving.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{parsingStatement ? 'Parsing...' : 'Upload CSV / PDF'}</span>
                <input
                  type="file"
                  accept=".csv,.pdf,text/csv,application/pdf"
                  onChange={(e) => {
                    void handleFileChange(e);
                  }}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                disabled={parsingStatement}
                onClick={() => {
                  void runStatementParse('sample-indian-bank-statement.csv', 'csv', SAMPLE_BANK_CSV);
                }}
                className="px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-xs font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 cursor-pointer"
              >
                Preview Sample CSV
              </button>
            </div>
          </div>

          {previewRows.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold">
                  Import Preview: {importFileName} ({previewRows.length} rows)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewRows([])}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70 hover:bg-[#10231C]/5 cursor-pointer"
                  >
                    Discard Preview
                  </button>
                  <button
                    type="button"
                    disabled={confirmingImport}
                    onClick={() => {
                      void handleConfirmImport();
                    }}
                    className="px-4 py-2 rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] cursor-pointer"
                  >
                    {confirmingImport ? 'Importing...' : 'Confirm & Import Selected'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                      <th className="py-2 pr-3">Import</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Merchant & Narration</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
                    {previewRows.map((row, idx) => (
                      <tr key={`${row.rowIndex}-${idx}`}>
                        <td className="py-2.5 pr-3">
                          <input
                            type="checkbox"
                            checked={row.include}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setPreviewRows((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, include: checked } : item))
                              );
                            }}
                            aria-label={`Include row ${row.rowIndex}`}
                            className="w-4 h-4 accent-[#0E7C66]"
                          />
                        </td>
                        <td className="py-2.5 pr-3 font-mono whitespace-nowrap">{row.transactionDate}</td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium">{row.merchant}</p>
                          <p className="text-[11px] text-[#10231C]/60 dark:text-[#F3F6F2]/60 truncate max-w-xs">
                            {row.title} · {row.paymentMethod}
                          </p>
                        </td>
                        <td
                          className={`py-2.5 pr-3 font-mono tabular-nums font-semibold whitespace-nowrap ${
                            row.transactionType === 'income' ? 'text-[#0E7C66] dark:text-[#6EE7B7]' : ''
                          }`}
                        >
                          {row.transactionType === 'income' ? '+' : '-'}
                          {formatINR(row.amount)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={row.selectedCategory}
                            onChange={(e) => {
                              const cat = e.target.value;
                              setPreviewRows((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selectedCategory: cat, sendToReviewQueue: false } : item
                                )
                              );
                            }}
                            aria-label={`Category for ${row.merchant}`}
                            className="px-2 py-1 rounded border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                          >
                            {ALL_EXPENSE_CATEGORY_OPTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3 text-[11px]">
                          {row.duplicateStatus === 'exact_duplicate' ? (
                            <span className="text-[#E4572E] font-semibold">Exact Duplicate (Skip)</span>
                          ) : row.duplicateStatus === 'possible_duplicate' ? (
                            <span className="text-[#F2B632] font-semibold">Possible Duplicate</span>
                          ) : row.sendToReviewQueue ? (
                            <span className="text-[#E4572E]">Needs Confirmation</span>
                          ) : (
                            <span className="text-[#0E7C66] dark:text-[#6EE7B7]">
                              Ready ({Math.round(row.aiConfidence * 100)}%)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* 4. Review Queue + AI Recurring Insights */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F2B632]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold">Review Queue</h2>
              </div>
              <span className="font-mono tabular-nums text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                {overview?.reviewQueue.length ?? 0} pending
              </span>
            </div>

            {!overview || overview.reviewQueue.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                All incoming transactions are verified. Uncertain entries or possible duplicates will appear here for confirmation.
              </p>
            ) : (
              <div className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
                {overview.reviewQueue.map((item) => (
                  <div key={item.id} className="py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{item.rawMerchant}</p>
                        <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                          {item.transactionDate} · {item.paymentMethod} · {item.reason.replace('_', ' ')} · AI {Math.round(item.aiConfidence * 100)}%
                        </p>
                        <p className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1">
                          {item.aiExplanation}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold shrink-0">
                        {item.transactionType === 'income' ? '+' : '-'}
                        {formatINR(item.amount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={reviewCategoryOverrides[item.id] ?? item.predictedCategory}
                        onChange={(e) =>
                          setReviewCategoryOverrides((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        aria-label={`Select category for ${item.rawMerchant}`}
                        className="px-2.5 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                      >
                        {SMART_TRANSACTION_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          void handleResolveReview(item.id, 'approve', item.predictedCategory);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleResolveReview(item.id, 'reject', item.predictedCategory);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E4572E]/40 text-[#E4572E] text-xs font-semibold hover:bg-[#E4572E]/10 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">AI Spending & Recurring Summary</h2>

            {overview && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 pb-3 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
                  <div>
                    <p className="text-[#10231C]/65 dark:text-[#F3F6F2]/65">Month-over-Month</p>
                    <p className="font-mono tabular-nums text-base font-bold mt-0.5">
                      {overview.summary.monthOverMonthDeltaPercent === null
                        ? 'Baseline Month'
                        : `${overview.summary.monthOverMonthDeltaPercent > 0 ? '+' : ''}${overview.summary.monthOverMonthDeltaPercent}%`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#10231C]/65 dark:text-[#F3F6F2]/65">Estimated Savings Opportunity</p>
                    <p className="font-mono tabular-nums text-base font-bold text-[#0E7C66] dark:text-[#6EE7B7] mt-0.5">
                      {formatINR(overview.summary.potentialMonthlySavingsEstimate)}/mo
                    </p>
                  </div>
                </div>

                {overview.summary.unusualAlerts.map((alert, i) => (
                  <div key={i} className="flex items-start gap-2 text-[#E4572E]">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{alert}</p>
                  </div>
                ))}

                <div>
                  <p className="font-semibold mb-1.5">Top Monthly Categories</p>
                  {overview.summary.topCategories.length === 0 ? (
                    <p className="text-[#10231C]/60 dark:text-[#F3F6F2]/60">No current-month expenses yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {overview.summary.topCategories.map((c) => (
                        <div key={c.category} className="flex items-center justify-between">
                          <span>{c.category}</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(c.amount)} ({c.percentage}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-semibold mb-1.5">Recurring Merchants Detected</p>
                  {overview.summary.recurringDetected.length === 0 ? (
                    <p className="text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                      Recurring subscriptions appear once a merchant repeats across cycles.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {overview.summary.recurringDetected.map((rec) => (
                        <div key={rec.merchant} className="flex items-center justify-between">
                          <span>{rec.merchant} ({rec.occurrences}x)</span>
                          <span className="font-mono tabular-nums">~{formatINR(rec.estimatedMonthlyAmount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* 5. Full Searchable Ledger with Inline Category Override */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">Recent Automatically & Manually Tracked Ledger</h2>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                Search merchants, filter credits/debits, or override any AI category inline.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#10231C]/45 dark:text-[#F3F6F2]/45" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant or category..."
                  aria-label="Search transactions"
                  className="pl-8 pr-3 py-2 min-h-[38px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                />
              </div>

              <select
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
                aria-label="Filter transactions"
                className="px-3 py-2 min-h-[38px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
              >
                <option value="all">All Types</option>
                <option value="expense">Debits / Expenses</option>
                <option value="income">Credits / Income</option>
                <option value="needs_review">Needs Review</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort transactions"
                className="px-3 py-2 min-h-[38px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
              >
                <option value="date">Newest Date</option>
                <option value="amount">Highest Amount</option>
              </select>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-xs font-semibold hover:bg-[#10231C]/5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 rounded-lg bg-[#10231C]/6 dark:bg-[#F3F6F2]/8" />
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              No transactions match your current filter.
            </p>
          ) : (
            <div className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
              {filteredTransactions.slice(0, 40).map((tx) => (
                <div key={tx.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{tx.merchant || tx.title}</p>
                    <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-0.5">
                      {tx.transactionDate} · {tx.paymentMethod || 'Manual'} · {(tx.sourceType || 'manual').replace('_', ' ')}
                      {tx.aiConfidence !== null && tx.aiConfidence !== undefined
                        ? ` · AI ${Math.round(tx.aiConfidence * 100)}%`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <select
                      value={tx.category}
                      onChange={(e) => {
                        void handleInlineCategoryChange(tx.id, e.target.value);
                      }}
                      aria-label={`Edit category for ${tx.title}`}
                      className="px-2.5 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                    >
                      {ALL_EXPENSE_CATEGORY_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <span
                      className={`font-mono tabular-nums text-sm font-semibold min-w-[96px] text-right ${
                        tx.transactionType === 'income'
                          ? 'text-[#0E7C66] dark:text-[#6EE7B7]'
                          : 'text-[#10231C] dark:text-[#F3F6F2]'
                      }`}
                    >
                      {tx.transactionType === 'income' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        void handleDeleteTx(tx.id);
                      }}
                      aria-label={`Delete ${tx.title}`}
                      className="p-1.5 rounded-md text-[#10231C]/45 dark:text-[#F3F6F2]/45 hover:text-[#E4572E] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 6. Recent Sync Logs */}
        {overview && overview.syncLogs.length > 0 && (
          <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#0E7C66]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold">Recent Synchronization Activity</h2>
            </div>
            <div className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8 text-xs">
              {overview.syncLogs.slice(0, 8).map((log) => (
                <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold capitalize">{log.sourceType.replace('_', ' ')}</span>
                    <span className="text-[#10231C]/70 dark:text-[#F3F6F2]/70"> · {log.message}</span>
                  </div>
                  <span className="font-mono text-[#10231C]/55 dark:text-[#F3F6F2]/55">
                    {log.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
