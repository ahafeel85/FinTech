import React, { useState } from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';

export function SignupPage() {
  const { setUser, setVerificationNotice, navigate } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [seedSampleData, setSeedSampleData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.signup({ fullName, email, password, seedSampleData });
      setUser(res.user);
      setVerificationNotice(res.verificationNotice ?? null);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-7 sm:p-8 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Create your ArthaRise account</h1>
            <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
              Start tracking INR expenses, savings goals, and investments privately.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg border border-[#E4572E]/35 bg-[#E4572E]/10 text-sm text-[#E4572E]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="signup-name" className="block text-sm font-medium">
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ananya Deshmukh"
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="block text-sm font-medium">
                Email Address
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya@example.in"
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-password" className="block text-sm font-medium">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] text-sm focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
              <ul className="grid grid-cols-2 gap-1.5 pt-1 text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                <li className={`flex items-center gap-1.5 ${hasLength ? 'text-[#0E7C66] dark:text-[#6EE7B7]' : ''}`}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> 8+ characters
                </li>
                <li className={`flex items-center gap-1.5 ${hasUpper ? 'text-[#0E7C66] dark:text-[#6EE7B7]' : ''}`}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> 1 uppercase
                </li>
                <li className={`flex items-center gap-1.5 ${hasLower ? 'text-[#0E7C66] dark:text-[#6EE7B7]' : ''}`}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> 1 lowercase
                </li>
                <li className={`flex items-center gap-1.5 ${hasDigit ? 'text-[#0E7C66] dark:text-[#6EE7B7]' : ''}`}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> 1 number
                </li>
              </ul>
            </div>

            <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={seedSampleData}
                onChange={(e) => setSeedSampleData(e.target.checked)}
                className="mt-0.5 accent-[#0E7C66]"
              />
              <span className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                Pre-populate sample Indian household transactions, budgets, and goals so I can explore charts immediately (you can delete or edit them anytime).
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <p className="text-[11px] text-center text-[#10231C]/65 dark:text-[#F3F6F2]/65 leading-relaxed">
            By creating an account, you acknowledge ArthaRise&apos;s{' '}
            <button
              type="button"
              onClick={() => navigate('/privacy')}
              className="underline hover:text-[#0E7C66] cursor-pointer"
            >
              Privacy Policy
            </button>
            ,{' '}
            <button
              type="button"
              onClick={() => navigate('/terms')}
              className="underline hover:text-[#0E7C66] cursor-pointer"
            >
              Terms
            </button>
            , and{' '}
            <button
              type="button"
              onClick={() => navigate('/disclaimer')}
              className="underline hover:text-[#0E7C66] cursor-pointer"
            >
              Educational Disclaimer
            </button>
            .
          </p>

          <p className="text-xs text-center text-[#10231C]/70 dark:text-[#F3F6F2]/70 pt-2 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="font-semibold text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
            >
              Sign in
            </button>
          </p>
        </div>
      </main>
    </div>
  );
}
