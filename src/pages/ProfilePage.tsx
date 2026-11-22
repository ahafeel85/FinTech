import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import type { RiskProfile } from '../lib/types.ts';

export function ProfilePage() {
  const { user, setUser, verificationNotice, setVerificationNotice } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [monthlyIncome, setMonthlyIncome] = useState(String(user?.monthlyIncome ?? 0));
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(user?.riskProfile || 'moderate');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setMonthlyIncome(String(user.monthlyIncome ?? 0));
      setRiskProfile(user.riskProfile);
    }
  }, [user?.id, user?.fullName, user?.monthlyIncome, user?.riskProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        monthlyIncome: Math.max(0, Number(monthlyIncome) || 0),
        riskProfile,
      });
      setUser(res.profile);
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setError(null);
    try {
      const res = await api.verifyEmail(verifyCode.trim());
      setUser(res.user);
      setVerificationNotice(null);
      setMessage('Email address verified.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    } finally {
      setVerifying(false);
    }
  };

  const handleResendCode = async () => {
    setError(null);
    try {
      const res = await api.resendVerification();
      setVerificationNotice(res.verificationNotice ?? res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not issue verification code.');
    }
  };

  return (
    <AppShell
      title="User Profile"
      subtitle="Manage your personal financial profile, monthly income target, and email verification status."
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

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 flex items-center gap-5">
          <div className="w-16 h-16 rounded-full overflow-hidden border border-[#10231C]/15 dark:border-[#F3F6F2]/15 shrink-0 bg-[#0E7C66]/15 flex items-center justify-center">
            {!avatarFailed ? (
              <img
                src="/src/assets/images/avatar_aarav_profile_1795314828113.jpg"
                alt={user?.fullName || 'Profile portrait'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-lg font-bold text-[#0E7C66]">
                {(user?.fullName || 'A').slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold truncate">{user?.fullName}</h2>
            <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/70 truncate">{user?.email}</p>
            <p className="text-xs mt-1 inline-flex items-center gap-1.5 text-[#0E7C66] dark:text-[#6EE7B7]">
              {user?.emailVerified ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Verified Email
                </>
              ) : (
                <span className="text-[#E4572E]">Email verification pending</span>
              )}
            </p>
          </div>
        </section>

        {user && !user.emailVerified && (
          <section className="bg-white dark:bg-[#14251D] border border-[#F2B632]/50 rounded-xl p-6 space-y-3">
            <h3 className="font-display text-base font-semibold">Complete Email Verification</h3>
            {verificationNotice && (
              <p className="text-xs font-mono text-[#0E7C66] dark:text-[#F2B632]">{verificationNotice}</p>
            )}
            <form onSubmit={handleVerifyEmail} className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                aria-label="Email verification code"
                className="w-40 px-3.5 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono text-sm"
              />
              <button
                type="submit"
                disabled={verifying}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-xs font-semibold cursor-pointer"
              >
                {verifying ? 'Verifying...' : 'Verify Email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleResendCode();
                }}
                className="px-3 py-2 min-h-[40px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-xs font-medium cursor-pointer"
              >
                Resend Code
              </button>
            </form>
          </section>
        )}

        <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className="block text-sm font-medium">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="profile-income" className="block text-sm font-medium">
                  Baseline Monthly Income (₹)
                </label>
                <input
                  id="profile-income"
                  type="number"
                  min={0}
                  step={500}
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-risk" className="block text-sm font-medium">
                  Savings & Risk Profile
                </label>
                <select
                  id="profile-risk"
                  value={riskProfile}
                  onChange={(e) => setRiskProfile(e.target.value as RiskProfile)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                >
                  <option value="conservative">Conservative (Capital Preservation)</option>
                  <option value="moderate">Moderate (Balanced Growth)</option>
                  <option value="growth">Growth (Long-Term Equity Horizon)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 min-h-[42px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
