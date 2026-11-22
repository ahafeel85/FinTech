import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { AnimatedRupee } from '../components/ui/AnimatedRupee.tsx';
import { SpendingDonut, getCategoryColor } from '../components/charts/SpendingDonut.tsx';
import { formatINR, mapCategoryToBudgetGroup } from '../lib/calculations/finance.ts';
import {
  ALL_EXPENSE_CATEGORY_OPTIONS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type FinancialGoal,
  type Transaction,
  type TransactionType,
} from '../lib/types.ts';

export function DashboardPage() {
  const { user, verificationNotice, ledgerVersion, bumpLedgerVersion, navigate } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | 'expense' | 'income'>('all');

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('Food');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingTx, setSavingTx] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [txRes, goalsRes] = await Promise.all([api.getTransactions(), api.getGoals()]);
      setTransactions(txRes.transactions);
      setGoals(goalsRes.goals);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, ledgerVersion]);

  const currentMonth = new Date().toISOString().slice(0, 7);

  const summary = useMemo(() => {
    const monthTx = transactions.filter((t) => t.transactionDate.startsWith(currentMonth));
    const activeSet = monthTx.length > 0 ? monthTx : transactions;

    let income = 0;
    let expense = 0;
    const catMap = new Map<string, number>();
    for (const c of EXPENSE_CATEGORIES) catMap.set(c, 0);

    for (const t of activeSet) {
      if (t.transactionType === 'income') {
        income += t.amount;
      } else {
        expense += t.amount;
        const grouped = mapCategoryToBudgetGroup(t.category);
        catMap.set(grouped, (catMap.get(grouped) ?? 0) + t.amount);
      }
    }

    const net = income - expense;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;

    return {
      isCurrentMonth: monthTx.length > 0,
      income,
      expense,
      net,
      savingsRate,
      slices: EXPENSE_CATEGORIES.map((c) => ({
        category: c,
        amount: catMap.get(c) ?? 0,
        color: getCategoryColor(c),
      })),
    };
  }, [transactions, currentMonth]);

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }

    setSavingTx(true);
    setError(null);
    try {
      const res = await api.createTransaction({
        title: title.trim(),
        amount: numericAmount,
        category,
        transactionType: txType,
        transactionDate: txDate,
      });
      setTransactions((prev) => [res.transaction, ...prev]);
      setTitle('');
      setAmount('');
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to log transaction.');
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (id: string) => {
    try {
      await api.deleteTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete transaction.');
    }
  };

  const handleInlineCategory = async (id: string, nextCategory: string) => {
    try {
      const res = await api.updateTransaction(id, { category: nextCategory });
      setTransactions((prev) => prev.map((t) => (t.id === id ? res.transaction : t)));
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update transaction category.');
    }
  };

  const visibleLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (ledgerTypeFilter !== 'all' && t.transactionType !== ledgerTypeFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.merchant || ''} ${t.category} ${t.paymentMethod || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, ledgerSearch, ledgerTypeFilter]);

  return (
    <AppShell
      title={`Welcome back, ${user?.fullName?.split(' ')[0] || 'Member'}`}
      subtitle="Your monthly rupee cashflow, active savings goals, and recent ledger entries."
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/auto-tracking')}
            className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-xs font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Auto-Track
          </button>
          <button
            type="button"
            onClick={() => navigate('/insights')}
            className="px-3.5 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            AI Insights
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {user && !user.emailVerified && (
          <div className="bg-white dark:bg-[#14251D] border border-[#F2B632]/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold">Verify your email address</p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-0.5">
                {verificationNotice || 'Confirm your 6-digit verification code in your profile settings.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="px-3.5 py-2 min-h-[38px] rounded-lg bg-[#F2B632] text-[#10231C] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Verify in Profile
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}

        {/* 4 KPI Strip */}
        <section aria-label="Monthly cashflow summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              {summary.isCurrentMonth ? 'This Month Income' : 'Total Logged Income'}
            </p>
            <p className="text-2xl font-bold text-[#0E7C66] dark:text-[#6EE7B7] mt-1.5">
              <AnimatedRupee value={summary.income} />
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              {summary.isCurrentMonth ? 'This Month Expenses' : 'Total Logged Expenses'}
            </p>
            <p className="text-2xl font-bold text-[#E4572E] mt-1.5">
              <AnimatedRupee value={summary.expense} />
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Net Cashflow</p>
            <p className="text-2xl font-bold mt-1.5">
              <AnimatedRupee value={summary.net} />
            </p>
          </div>

          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-5">
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Savings Rate</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#10231C] dark:text-[#F2B632] mt-1.5">
              {summary.savingsRate}%
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Quick Entry Form + Recent Transactions */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-lg font-semibold">Log Transaction</h2>
                <div className="inline-flex p-1 rounded-lg bg-[#10231C]/8 dark:bg-[#F3F6F2]/10">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('expense');
                      setCategory('Food');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      txType === 'expense'
                        ? 'bg-white dark:bg-[#14251D] text-[#E4572E]'
                        : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
                    }`}
                  >
                    Expense
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('income');
                      setCategory('Salary');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      txType === 'income'
                        ? 'bg-white dark:bg-[#14251D] text-[#0E7C66] dark:text-[#6EE7B7]'
                        : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
                    }`}
                  >
                    Income
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddTransaction} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={txType === 'expense' ? 'e.g. Metro Card Top-up' : 'e.g. Consulting Fee'}
                  aria-label="Transaction description"
                  className="sm:col-span-5 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                />
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  aria-label="Amount in rupees"
                  className="sm:col-span-3 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Category"
                  className="sm:col-span-4 px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                >
                  {(txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  aria-label="Transaction date"
                  className="sm:col-span-5 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono"
                />
                <button
                  type="submit"
                  disabled={savingTx}
                  className="sm:col-span-7 inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{savingTx ? 'Saving...' : 'Add Entry'}</span>
                </button>
              </form>
            </section>

            {/* Recent Ledger */}
            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold">Recent Ledger</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#10231C]/45 dark:text-[#F3F6F2]/45" aria-hidden="true" />
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Search ledger..."
                      aria-label="Search recent ledger"
                      className="pl-7 pr-2.5 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs w-36"
                    />
                  </div>
                  <select
                    value={ledgerTypeFilter}
                    onChange={(e) => setLedgerTypeFilter(e.target.value as typeof ledgerTypeFilter)}
                    aria-label="Filter recent ledger type"
                    className="px-2 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-xs"
                  >
                    <option value="all">All</option>
                    <option value="expense">Debits</option>
                    <option value="income">Credits</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => navigate('/auto-tracking')}
                    className="text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                  >
                    Full Ledger
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-10 rounded-lg bg-[#10231C]/6 dark:bg-[#F3F6F2]/8" />
                  ))}
                </div>
              ) : visibleLedger.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-sm font-medium">No matching transactions recorded</p>
                  <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                    Add an entry above, import a statement in Automatic Tracking, or load starter data from Settings.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
                  {visibleLedger.slice(0, 10).map((tx) => (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{tx.merchant || tx.title}</p>
                        <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 mt-0.5">
                          {tx.transactionDate} · {tx.paymentMethod || 'Manual'} · {(tx.sourceType || 'manual').replace('_', ' ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={tx.category}
                          onChange={(e) => {
                            void handleInlineCategory(tx.id, e.target.value);
                          }}
                          aria-label={`Category for ${tx.title}`}
                          className="hidden sm:block px-2 py-1 rounded border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-[11px]"
                        >
                          {ALL_EXPENSE_CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold ${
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
          </div>

          {/* Right Column: Spending Donut + Active Goals */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Spending Split</h2>
                <button
                  type="button"
                  onClick={() => navigate('/analytics')}
                  className="text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                >
                  Manage Budgets
                </button>
              </div>
              {summary.expense > 0 ? (
                <SpendingDonut slices={summary.slices} />
              ) : (
                <p className="text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65 py-6 text-center">
                  Log an expense to visualize category distribution.
                </p>
              )}
            </section>

            <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Goal Progress</h2>
                <button
                  type="button"
                  onClick={() => navigate('/goals')}
                  className="text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                >
                  Open Goals
                </button>
              </div>

              {goals.length === 0 ? (
                <div className="py-4 text-center space-y-3">
                  <p className="text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                    No active financial goals yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/goals')}
                    className="px-4 py-2 rounded-lg bg-[#0E7C66] text-white text-xs font-semibold cursor-pointer"
                  >
                    Create First Goal
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {goals.slice(0, 4).map((goal) => {
                    const ratio = Math.min(1, goal.targetAmount > 0 ? goal.currentAmount / goal.targetAmount : 0);
                    const pct = Math.round(ratio * 100);
                    return (
                      <div key={goal.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium truncate">{goal.title}</span>
                          <span className="font-mono tabular-nums text-xs text-[#0E7C66] dark:text-[#6EE7B7]">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#10231C]/10 dark:bg-[#F3F6F2]/12 overflow-hidden">
                          <div
                            className="h-full bg-[#0E7C66] origin-left transition-transform duration-300"
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                        <p className="text-xs font-mono tabular-nums text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                          {formatINR(goal.currentAmount)} of {formatINR(goal.targetAmount)} · Target {goal.targetDate}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
