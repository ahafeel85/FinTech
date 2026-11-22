import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { AppShell } from '../components/ui/AppShell.tsx';
import { formatINR } from '../lib/calculations/finance.ts';
import type { FinancialGoal, GoalContribution } from '../lib/types.ts';

export function GoalsPage() {
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [contributions, setContributions] = useState<GoalContribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create/Edit goal state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Safety Net');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [savingGoal, setSavingGoal] = useState(false);

  // Contribution state per goal
  const [contribGoalId, setContribGoalId] = useState<string | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [savingContrib, setSavingContrib] = useState(false);

  const loadGoals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getGoals();
      setGoals(res.goals);
      setContributions(res.contributions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load goals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const resetGoalForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('Safety Net');
    setTargetAmount('');
    setCurrentAmount('0');
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(targetAmount);
    const currentNum = Number(currentAmount || 0);
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setError('Target amount must be greater than ₹0.');
      return;
    }

    setSavingGoal(true);
    setError(null);
    try {
      if (editingId) {
        const res = await api.updateGoal(editingId, {
          title: title.trim(),
          category,
          targetAmount: targetNum,
          targetDate,
        });
        setGoals((prev) => prev.map((g) => (g.id === editingId ? res.goal : g)));
      } else {
        const res = await api.createGoal({
          title: title.trim(),
          category,
          targetAmount: targetNum,
          currentAmount: Math.max(0, currentNum),
          targetDate,
        });
        setGoals((prev) => [res.goal, ...prev]);
      }
      resetGoalForm();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleStartEdit = (goal: FinancialGoal) => {
    setEditingId(goal.id);
    setTitle(goal.title);
    setCategory(goal.category);
    setTargetAmount(String(goal.targetAmount));
    setTargetDate(goal.targetDate);
  };

  const handleDeleteGoal = async (id: string) => {
    setError(null);
    try {
      await api.deleteGoal(id);
      setGoals((prev) => prev.filter((g) => g.id !== id));
      setContributions((prev) => prev.filter((c) => c.goalId !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete goal.');
    }
  };

  const handleAddContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoalId) return;
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Contribution amount must be greater than ₹0.');
      return;
    }

    setSavingContrib(true);
    setError(null);
    try {
      const res = await api.addContribution(contribGoalId, {
        amount: amt,
        note: contribNote.trim(),
      });
      setGoals((prev) => prev.map((g) => (g.id === contribGoalId ? res.goal : g)));
      setContributions((prev) => [res.contribution, ...prev]);
      setContribGoalId(null);
      setContribAmount('');
      setContribNote('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add contribution.');
    } finally {
      setSavingContrib(false);
    }
  };

  return (
    <AppShell
      title="Financial Goal Tracker"
      subtitle="Create target milestones in INR and record atomic contributions toward each goal."
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="p-3.5 rounded-lg border border-[#E4572E]/40 bg-[#E4572E]/10 text-sm text-[#E4572E]">
            {error}
          </div>
        )}

        {/* Create / Edit Goal Form */}
        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">
              {editingId ? 'Edit Financial Goal' : 'Create New Financial Goal'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetGoalForm}
                className="text-xs font-medium text-[#10231C]/70 dark:text-[#F3F6F2]/70 hover:underline cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSaveGoal} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Emergency Fund or MBA Corpus"
              aria-label="Goal title"
              className="sm:col-span-4 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Goal category"
              className="sm:col-span-2 px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
            >
              {['Safety Net', 'Housing', 'Education', 'Retirement', 'Lifestyle', 'Savings'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min={1}
              step="any"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="Target (₹)"
              aria-label="Target amount in rupees"
              className="sm:col-span-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
            />
            {!editingId && (
              <input
                type="number"
                min={0}
                step="any"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                placeholder="Starting (₹)"
                aria-label="Starting saved amount in rupees"
                className="sm:col-span-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
              />
            )}
            <input
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              aria-label="Target completion date"
              className={`${editingId ? 'sm:col-span-2' : 'sm:col-span-2'} px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono`}
            />
            <button
              type="submit"
              disabled={savingGoal}
              className="sm:col-span-12 sm:w-auto justify-self-start inline-flex items-center gap-2 px-5 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{savingGoal ? 'Saving...' : editingId ? 'Update Goal' : 'Create Goal'}</span>
            </button>
          </form>
        </section>

        {/* Goals Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((n) => (
              <div key={n} className="h-48 rounded-xl bg-white dark:bg-[#14251D] animate-pulse" />
            ))}
          </div>
        ) : goals.length === 0 ? (
          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-10 text-center space-y-2">
            <p className="font-display text-lg font-semibold">No financial goals yet</p>
            <p className="text-sm text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              Create your first savings target above to start tracking rupee contributions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {goals.map((goal) => {
              const ratio = Math.min(1, goal.targetAmount > 0 ? goal.currentAmount / goal.targetAmount : 0);
              const pct = Math.round(ratio * 100);
              const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
              const daysLeft = Math.ceil(
                (new Date(goal.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
              );

              return (
                <article
                  key={goal.id}
                  className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                        {goal.category} · Target {goal.targetDate} ({daysLeft > 0 ? `${daysLeft}d left` : 'Due'})
                      </p>
                      <h3 className="font-display text-lg font-semibold mt-0.5 truncate">{goal.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(goal)}
                        aria-label={`Edit ${goal.title}`}
                        className="p-2 rounded-lg hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleDeleteGoal(goal.id);
                        }}
                        aria-label={`Delete ${goal.title}`}
                        className="p-2 rounded-lg text-[#E4572E] hover:bg-[#E4572E]/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between font-mono tabular-nums text-sm">
                      <span className="font-semibold text-[#0E7C66] dark:text-[#6EE7B7]">
                        {formatINR(goal.currentAmount)}
                      </span>
                      <span className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                        {pct}% of {formatINR(goal.targetAmount)}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#10231C]/10 dark:bg-[#F3F6F2]/12 overflow-hidden">
                      <div
                        className="h-full bg-[#0E7C66] origin-left transition-transform duration-300"
                        style={{ transform: `scaleX(${ratio})` }}
                      />
                    </div>
                    <p className="text-xs font-mono tabular-nums text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                      {remaining === 0 ? 'Milestone reached' : `${formatINR(remaining)} remaining`}
                    </p>
                  </div>

                  {contribGoalId === goal.id ? (
                    <form onSubmit={handleAddContribution} className="pt-3 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="number"
                          required
                          min={1}
                          step="any"
                          value={contribAmount}
                          onChange={(e) => setContribAmount(e.target.value)}
                          placeholder="Amount (₹)"
                          aria-label="Contribution amount"
                          className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
                        />
                        <input
                          type="text"
                          value={contribNote}
                          onChange={(e) => setContribNote(e.target.value)}
                          placeholder="Note (optional)"
                          aria-label="Contribution note"
                          className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={savingContrib}
                          className="px-4 py-2 min-h-[38px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold cursor-pointer"
                        >
                          {savingContrib ? 'Adding...' : 'Confirm Contribution'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setContribGoalId(null)}
                          className="px-3 py-2 min-h-[38px] rounded-lg text-xs font-medium hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setContribGoalId(goal.id);
                        setContribAmount('');
                        setContribNote('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg border border-[#0E7C66] text-[#0E7C66] dark:text-[#6EE7B7] dark:border-[#6EE7B7]/40 text-xs font-semibold hover:bg-[#0E7C66]/8 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Contribution</span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Recent Contributions Ledger */}
        {contributions.length > 0 && (
          <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Recent Goal Contributions</h2>
            <div className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
              {contributions.slice(0, 10).map((c) => {
                const parentGoal = goals.find((g) => g.id === c.goalId);
                return (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{parentGoal?.title || 'Goal Contribution'}</p>
                      <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                        {c.note || 'Contribution'} · {c.createdAt.slice(0, 10)}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#0E7C66] dark:text-[#6EE7B7]">
                      +{formatINR(c.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
