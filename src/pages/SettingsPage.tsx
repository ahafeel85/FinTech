import { useState } from 'react';
import { Bell, Download, Database } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { sanitizeCsvCell } from '../lib/calculations/finance.ts';
import type { NotificationPreferences } from '../lib/types.ts';

export function SettingsPage() {
  const { user, theme, setThemeMode, setUser, bumpLedgerVersion } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const notifPrefs: NotificationPreferences = user?.notificationPreferences ?? {
    notifyNewTx: true,
    notifyReview: true,
    notifyBudget: true,
    notifyInsights: true,
  };

  const handleToggleNotifPref = async (key: keyof NotificationPreferences) => {
    setSavingNotif(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.updatePreferences({ [key]: !notifPrefs[key] });
      setUser(res.user);
      setMessage('Notification preferences updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save notification preferences.');
    } finally {
      setSavingNotif(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    setMessage(null);
    try {
      const { transactions } = await api.getTransactions();
      const header = ['Date', 'Merchant', 'Title', 'Category', 'Type', 'Method', 'Amount (INR)'];
      const rows = transactions.map((t) => [
        sanitizeCsvCell(t.transactionDate),
        sanitizeCsvCell(t.merchant || t.title),
        sanitizeCsvCell(t.title),
        sanitizeCsvCell(t.category),
        sanitizeCsvCell(t.transactionType),
        sanitizeCsvCell(t.paymentMethod || 'Manual'),
        sanitizeCsvCell(t.amount.toFixed(2)),
      ]);
      const csvContent = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `artharise-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage(`Exported ${transactions.length} transactions safely.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const handleLoadSampleData = async () => {
    setLoadingSample(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.loadSampleData();
      setUser(res.user);
      bumpLedgerVersion();
      setMessage('Sample Indian transactions, budgets, and goals loaded (if ledger was empty).');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load starter data.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <AppShell
      title="Account Settings"
      subtitle="Configure display theme, alert preferences, INR locale settings, and CSV ledger portability."
    >
      <div className="max-w-3xl space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}
        {message && (
          <div className="p-3.5 rounded-lg border border-[#0E7C66]/40 bg-[#0E7C66]/10 text-sm text-[#0E7C66] dark:text-[#6EE7B7]">
            {message}
          </div>
        )}

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Appearance & Theme</h2>
          <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70">
            Theme preference is stored in your account preferences on the server.
          </p>
          <div className="inline-flex p-1 rounded-lg bg-[#10231C]/8 dark:bg-[#F3F6F2]/10">
            <button
              type="button"
              onClick={() => {
                void setThemeMode('light');
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-[#10231C]'
                  : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
              }`}
            >
              Paper Light (#F3F6F2)
            </button>
            <button
              type="button"
              onClick={() => {
                void setThemeMode('dark');
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                theme === 'dark'
                  ? 'bg-[#14251D] text-white'
                  : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
              }`}
            >
              Forest Dark (#0B1712)
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#0E7C66]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold">Smart Transaction & Budget Alerts</h2>
          </div>
          <div className="space-y-3 text-sm">
            {(
              [
                ['notifyNewTx', 'Notify when transactions are auto-detected & categorized'],
                ['notifyReview', 'Alert when uncertain entries or possible duplicates enter Review Queue'],
                ['notifyBudget', 'Warn when category spending reaches 80% or exceeds monthly budget'],
                ['notifyInsights', 'Notify on recurring subscriptions or unusual monthly spending'],
              ] as Array<[keyof NotificationPreferences, string]>
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-xs sm:text-sm text-[#10231C]/85 dark:text-[#F3F6F2]/85">{label}</span>
                <input
                  type="checkbox"
                  disabled={savingNotif}
                  checked={notifPrefs[key]}
                  onChange={() => {
                    void handleToggleNotifPref(key);
                  }}
                  className="w-4 h-4 accent-[#0E7C66]"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-2">
          <h2 className="font-display text-lg font-semibold">Currency & Locale</h2>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75">
            All amounts, SIP models, and loan schedules are formatted using <span className="font-mono">INR (₹)</span> and Indian numbering (<span className="font-mono">en-IN</span>, Lakhs & Crores).
          </p>
        </section>

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Data Portability & Starter Ledger</h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={exporting}
              onClick={() => {
                void handleExportCsv();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{exporting ? 'Preparing CSV...' : 'Export Transactions CSV'}</span>
            </button>

            <button
              type="button"
              disabled={loadingSample}
              onClick={() => {
                void handleLoadSampleData();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-xs font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4" aria-hidden="true" />
              <span>{loadingSample ? 'Loading...' : 'Load Sample Indian Starter Data'}</span>
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
