import React, { useState } from 'react';
import { ArrowRight, KeyRound, Shield } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';

export function LoginPage() {
  const { setUser, navigate } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login({
        email,
        password,
        totpCode: mfaRequired ? totpCode : undefined,
      });

      if (res.mfaRequired) {
        setMfaRequired(true);
        setSubmitting(false);
        return;
      }

      if (res.user) {
        setUser(res.user);
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const res = await api.loginDemo();
      setUser(res.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start demo session.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    try {
      const res = await api.requestPasswordReset(resetEmail);
      setResetMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to request reset.');
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    try {
      const res = await api.confirmPasswordReset(resetToken, newPassword);
      setResetMessage(res.message);
      setShowReset(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid or expired reset token.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-7 sm:p-8 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {showReset ? 'Reset your password' : 'Sign in to ArthaRise'}
            </h1>
            <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
              {showReset
                ? 'Request a reset link or confirm with your token.'
                : 'Access your encrypted financial dashboard via HttpOnly cookie session.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg border border-[#E4572E]/35 bg-[#E4572E]/10 text-sm text-[#E4572E]">
              {error}
            </div>
          )}

          {resetMessage && (
            <div className="p-3 rounded-lg border border-[#0E7C66]/35 bg-[#0E7C66]/10 text-sm text-[#0E7C66] dark:text-[#6EE7B7]">
              {resetMessage}
            </div>
          )}

          {!showReset ? (
            <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="block text-sm font-medium">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.in"
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-sm font-medium">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowReset(true)}
                      className="text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
                  />
                </div>

                {mfaRequired && (
                  <div className="space-y-1.5 p-3.5 rounded-lg border border-[#0E7C66]/30 bg-[#0E7C66]/5">
                    <label htmlFor="login-totp" className="flex items-center gap-2 text-sm font-medium">
                      <Shield className="w-4 h-4 text-[#0E7C66]" aria-hidden="true" />
                      Authenticator 6-digit Code
                    </label>
                    <input
                      id="login-totp"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-white dark:bg-[#0B1712] font-mono tracking-widest text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <span>{submitting ? 'Verifying...' : mfaRequired ? 'Verify Code & Sign In' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>

              <div className="pt-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 space-y-3">
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={demoLoading}
                  className="w-full px-4 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-medium hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors cursor-pointer"
                >
                  {demoLoading ? 'Starting Demo Session...' : 'Explore Demo Account (Aarav Sharma)'}
                </button>
                <p className="text-xs text-center text-[#10231C]/70 dark:text-[#F3F6F2]/70">
                  New to ArthaRise?{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="font-semibold text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <form onSubmit={handleResetRequest} className="space-y-3">
                <label htmlFor="reset-email" className="block text-sm font-medium">
                  Account Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@example.in"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                />
                <button
                  type="submit"
                  className="w-full px-4 py-2.5 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] cursor-pointer"
                >
                  Request Reset Token
                </button>
              </form>

              <form onSubmit={handleResetConfirm} className="space-y-3 pt-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
                <div className="flex items-center gap-2 text-xs font-medium text-[#10231C]/70 dark:text-[#F3F6F2]/70">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Have a reset token?</span>
                </div>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  aria-label="Password reset token"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm font-mono"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New strong password"
                  aria-label="New password"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm"
                />
                <button
                  type="submit"
                  className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 text-sm font-medium cursor-pointer"
                >
                  Confirm New Password
                </button>
              </form>

              <button
                type="button"
                onClick={() => setShowReset(false)}
                className="text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
