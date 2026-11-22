import React, { useState } from 'react';
import { ShieldAlert, Sparkles } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import type { AiInsightReport } from '../lib/types.ts';

export function InsightsPage() {
  const { user, setUser } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [report, setReport] = useState<AiInsightReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleToggleConsent = async () => {
    if (!user) return;
    setSavingConsent(true);
    setError(null);
    try {
      const res = await api.updatePreferences({ aiConsent: !user.aiConsent });
      setUser(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update AI privacy preference.');
    } finally {
      setSavingConsent(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.generateAiInsights({
        question: question.trim() || undefined,
      });
      setReport(res.report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate AI insights.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell
      title="AI Financial Insights"
      subtitle="Server-side Gemini analysis of your anonymized INR category totals, savings rate, and financial goals."
    >
      <div className="space-y-6">
        {/* Privacy & Consent Card */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="font-display text-base font-semibold">AI Data Privacy Consent</h2>
            <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 leading-relaxed">
              Your name, email, and credentials are never sent to Gemini. Only aggregated category totals in ₹, risk profile, and sanitized recent expense labels are transmitted server-side when you request insights.
            </p>
          </div>
          <button
            type="button"
            disabled={savingConsent}
            onClick={() => {
              void handleToggleConsent();
            }}
            className={`px-4 py-2.5 min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              user?.aiConsent
                ? 'bg-[#0E7C66] text-white hover:bg-[#0B6654]'
                : 'border border-[#10231C]/20 dark:border-[#F3F6F2]/20 hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10'
            }`}
          >
            {savingConsent
              ? 'Updating...'
              : user?.aiConsent
                ? 'Consent Enabled (Click to Revoke)'
                : 'Enable AI Insights Consent'}
          </button>
        </section>

        {error && (
          <div role="alert" className="p-4 rounded-xl border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}

        {/* Prompt Form */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <form onSubmit={handleGenerate} className="space-y-3">
            <label htmlFor="ai-question" className="block text-sm font-medium">
              Ask a financial clarity question (optional)
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="ai-question"
                type="text"
                maxLength={300}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. How can I trim food & shopping spend to fund my emergency reserve faster?"
                className="flex-1 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
              />
              <button
                type="submit"
                disabled={loading || !user?.aiConsent}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Analyzing Snapshot...' : 'Generate Insights'}</span>
              </button>
            </div>
            {!user?.aiConsent && (
              <p className="text-xs text-[#E4572E]">
                Enable AI Data Privacy Consent above before generating insights.
              </p>
            )}
          </form>
        </section>

        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-36 rounded-xl bg-white dark:bg-[#14251D] animate-pulse" />
            ))}
          </div>
        )}

        {report && !loading && (
          <div className="space-y-6">
            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-2">
              <h2 className="font-display text-lg font-semibold">Executive Cashflow Summary</h2>
              <p className="text-sm text-[#10231C]/85 dark:text-[#F3F6F2]/85 leading-relaxed">
                {report.summary}
              </p>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
                <h3 className="font-display text-base font-semibold">Spending Patterns</h3>
                <ul className="space-y-2 text-sm text-[#10231C]/80 dark:text-[#F3F6F2]/80 list-disc pl-5">
                  {report.spendingPatterns.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>

              <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
                <h3 className="font-display text-base font-semibold">Budgeting Improvements</h3>
                <ul className="space-y-2 text-sm text-[#10231C]/80 dark:text-[#F3F6F2]/80 list-disc pl-5">
                  {report.budgetImprovements.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>

              <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
                <h3 className="font-display text-base font-semibold">Unusual Trends to Watch</h3>
                <ul className="space-y-2 text-sm text-[#10231C]/80 dark:text-[#F3F6F2]/80 list-disc pl-5">
                  {report.unusualTrends.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>

              <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
                <h3 className="font-display text-base font-semibold">Recommended Savings Habits</h3>
                <ul className="space-y-2 text-sm text-[#10231C]/80 dark:text-[#F3F6F2]/80 list-disc pl-5">
                  {report.savingsHabits.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-2">
              <h3 className="font-display text-base font-semibold">SIP & EMI Literacy Note</h3>
              <p className="text-sm text-[#10231C]/80 dark:text-[#F3F6F2]/80 leading-relaxed">
                {report.sipAndEmiEducation}
              </p>
            </section>

            <div className="flex items-start gap-2.5 p-4 rounded-xl border border-[#10231C]/10 dark:border-[#F3F6F2]/10 text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#F2B632]" aria-hidden="true" />
              <p>{report.disclaimer}</p>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
