import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { SpendingDonut, getCategoryColor } from '../components/charts/SpendingDonut.tsx';
import { MonthlyTrendChart } from '../components/charts/MonthlyTrendChart.tsx';
import { formatINR, mapCategoryToBudgetGroup } from '../lib/calculations/finance.ts';
import { EXPENSE_CATEGORIES, type Budget, type ExpenseCategory, type Transaction } from '../lib/types.ts';

export function AnalyticsPage() {
  const { ledgerVersion, bumpLedgerVersion } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [budgetCat, setBudgetCat] = useState<ExpenseCategory>('Food');
  const [budgetLimit, setBudgetLimit] = useState('10000');
  const [savingBudget, setSavingBudget] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [txRes, budgetRes] = await Promise.all([api.getTransactions(), api.getBudgets()]);
      setTransactions(txRes.transactions);
      setBudgets(budgetRes.budgets);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics, ledgerVersion]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const t of transactions) {
      months.add(t.transactionDate.slice(0, 7));
    }
    return Array.from(months).sort().reverse();
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    if (selectedMonth === 'all') return transactions;
    return transactions.filter((t) => t.transactionDate.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const categorySummary = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    const smartTotals = new Map<string, number>();
    for (const cat of EXPENSE_CATEGORIES) totals.set(cat, 0);

    for (const tx of filteredTransactions) {
      if (tx.transactionType === 'expense') {
        const grouped = mapCategoryToBudgetGroup(tx.category);
        totals.set(grouped, (totals.get(grouped) ?? 0) + tx.amount);
        smartTotals.set(tx.category, (smartTotals.get(tx.category) ?? 0) + tx.amount);
      }
    }

    const totalExpense = Array.from(totals.values()).reduce((a, b) => a + b, 0);
    const budgetMap = new Map(budgets.map((b) => [b.category, b.monthlyLimit]));

    return {
      totalExpense,
      slices: EXPENSE_CATEGORIES.map((category) => ({
        category,
        amount: totals.get(category) ?? 0,
        color: getCategoryColor(category),
        budget: budgetMap.get(category) ?? null,
      })),
      smartBreakdown: Array.from(smartTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([category, amount]) => ({
          category,
          amount,
          percent: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
        })),
    };
  }, [filteredTransactions, budgets]);

  const monthlyTrend = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      const ym = tx.transactionDate.slice(0, 7);
      const entry = map.get(ym) ?? { income: 0, expense: 0 };
      if (tx.transactionType === 'income') entry.income += tx.amount;
      else entry.expense += tx.amount;
      map.set(ym, entry);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([ym, vals]) => ({
        monthLabel: ym,
        income: vals.income,
        expense: vals.expense,
      }));
  }, [transactions]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = Number(budgetLimit);
    if (!Number.isFinite(limitNum) || limitNum <= 0) {
      setError('Budget limit must be greater than ₹0.');
      return;
    }
    setSavingBudget(true);
    setError(null);
    try {
      const res = await api.upsertBudget({ category: budgetCat, monthlyLimit: limitNum });
      setBudgets((prev) => {
        const without = prev.filter((b) => b.category !== res.budget.category);
        return [...without, res.budget].sort((a, b) => a.category.localeCompare(b.category));
      });
      bumpLedgerVersion();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save budget limit.');
    } finally {
      setSavingBudget(false);
    }
  };

  return (
    <AppShell
      title="Spending Analytics"
      subtitle="Analyze category percentages, monthly income vs expense trends, and custom category budgets."
      actions={
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          aria-label="Filter analytics by month"
          className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-white dark:bg-[#14251D] text-xs font-medium"
        >
          <option value="all">All Logged Months</option>
          {availableMonths.map((ym) => (
            <option key={ym} value={ym}>
              {ym}
            </option>
          ))}
        </select>
      }
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-72 rounded-xl bg-white dark:bg-[#14251D] border border-[#10231C]/10 animate-pulse" />
            <div className="h-72 rounded-xl bg-white dark:bg-[#14251D] border border-[#10231C]/10 animate-pulse" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Category Breakdown</h2>
                <span className="font-mono tabular-nums text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                  {filteredTransactions.filter((t) => t.transactionType === 'expense').length} expense entries
                </span>
              </div>
              {categorySummary.totalExpense > 0 ? (
                <SpendingDonut slices={categorySummary.slices} />
              ) : (
                <p className="py-12 text-center text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                  No expenses logged for this period. Add expenses on your Dashboard to populate analytics.
                </p>
              )}
            </section>

            <section className="lg:col-span-6 bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold">Monthly Income vs Expenses</h2>
              {monthlyTrend.length > 0 ? (
                <MonthlyTrendChart data={monthlyTrend} />
              ) : (
                <p className="py-12 text-center text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                  Monthly trend bars appear once transactions are logged.
                </p>
              )}
            </section>
          </div>
        )}

        {/* Budgets Comparison & Editor */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 pb-5">
            <div>
              <h2 className="font-display text-lg font-semibold">Monthly Category Budgets</h2>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/70 mt-1">
                Compare actual spending against target category limits to spot overspend early.
              </p>
            </div>

            <form onSubmit={handleSaveBudget} className="flex flex-wrap items-center gap-2.5">
              <select
                value={budgetCat}
                onChange={(e) => setBudgetCat(e.target.value as ExpenseCategory)}
                aria-label="Budget category"
                className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={100}
                step={100}
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                aria-label="Monthly budget limit in rupees"
                className="w-32 px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
              />
              <button
                type="submit"
                disabled={savingBudget}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer"
              >
                {savingBudget ? 'Saving...' : 'Set Limit'}
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {categorySummary.slices.map((item) => {
              const limit = item.budget;
              const ratio = limit && limit > 0 ? Math.min(1, item.amount / limit) : 0;
              const overBudget = limit !== null && item.amount > limit;

              return (
                <div key={item.category} className="py-2 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{item.category}</span>
                    <span
                      className={`font-mono tabular-nums text-xs ${
                        overBudget ? 'text-[#E4572E] font-semibold' : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
                      }`}
                    >
                      {formatINR(item.amount)} {limit ? `/ ${formatINR(limit)}` : '· No limit'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#10231C]/10 dark:bg-[#F3F6F2]/12 overflow-hidden">
                    <div
                      className={`h-full origin-left transition-transform duration-300 ${
                        overBudget ? 'bg-[#E4572E]' : 'bg-[#0E7C66]'
                      }`}
                      style={{ transform: `scaleX(${limit ? ratio : 0})` }}
                    />
                  </div>
                  {overBudget && (
                    <p className="text-xs text-[#E4572E]">
                      Over limit by {formatINR(item.amount - (limit ?? 0))}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {categorySummary.smartBreakdown.length > 0 && (
          <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Detailed Smart-Category Report</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {categorySummary.smartBreakdown.map((item) => (
                <div
                  key={item.category}
                  className="flex items-center justify-between py-2 border-b border-[#10231C]/8 dark:border-[#F3F6F2]/8"
                >
                  <span className="font-medium">{item.category}</span>
                  <span className="font-mono tabular-nums text-[#10231C]/75 dark:text-[#F3F6F2]/75">
                    {formatINR(item.amount)} ({item.percent}%)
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
