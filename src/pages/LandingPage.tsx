import { useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';
import { ThemeToggle } from '../components/ui/ThemeToggle.tsx';
import { SipCalculator } from '../components/calculators/SipCalculator.tsx';
import { EmiCalculator } from '../components/calculators/EmiCalculator.tsx';

export function LandingPage() {
  const { user, navigate } = useAuth();
  const [calcTab, setCalcTab] = useState<'sip' | 'emi'>('sip');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2] transition-colors">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium tracking-wide text-[#0E7C66] dark:text-[#F2B632]">
                Personal Finance for India · INR (₹) · en-IN
              </p>
              <h1
                className="font-display font-bold tracking-tight text-[#10231C] dark:text-[#F3F6F2]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)', lineHeight: 1.08 }}
              >
                Your Money. Your Goals. Your Future.
              </h1>
              <p className="text-base sm:text-lg text-[#10231C]/75 dark:text-[#F3F6F2]/80 max-w-xl leading-relaxed">
                Track monthly income and household expenses in rupees, model mutual fund SIPs and reducing-balance loan EMIs, fund life goals atomically, and review private AI financial insights.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => navigate(user ? '/dashboard' : '/signup')}
                  className="inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E7C66]"
                >
                  <span>{user ? 'Open Your Dashboard' : 'Create Free Account'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-lg border border-[#10231C]/20 dark:border-[#F3F6F2]/20 bg-white dark:bg-[#14251D] text-sm font-semibold hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors cursor-pointer"
                >
                  {user ? 'Explore SIP Calculator' : 'Try Demo Account'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full rounded-xl overflow-hidden border border-[#10231C]/12 dark:border-[#F3F6F2]/12 bg-[#14251D] min-h-[300px] lg:min-h-[420px]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_artharise_wealth_1795314828410.jpg"
                    alt="Modern Indian workspace with financial growth tablet and sunlit desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover lg:h-full"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0E7C66]/20 to-[#14251D] text-white">
                    <TrendingUp className="w-10 h-10 text-[#F2B632] mb-3" />
                    <p className="font-display text-lg font-semibold">ArthaRise Wealth Workspace</p>
                    <p className="text-xs text-white/75 mt-1">Structured clarity for Indian households</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/80 via-black/45 to-transparent text-white">
                  <p className="text-xs font-medium text-[#F2B632]">Built for Clarity</p>
                  <p className="text-sm font-medium mt-0.5">
                    Real-time INR cashflow, atomic goal ledgers, and consent-first Gemini insights.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column benchmark strip placed below Hero */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10 pt-8 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0E7C66] dark:text-[#6EE7B7]">
                ₹100 Cr+
              </p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
                SIP & Loan EMI modeling precision up to ₹100 Cr
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold">0% – 40%</p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
                Full support including zero-interest edge cases
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold">6 Categories</p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
                Food, Bills, Transport, Shopping, Entertainment, Other
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#F2B632]">HttpOnly + MFA</p>
              <p className="text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
                Cookie sessions, TOTP 2FA, and strict ownership isolation
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-14 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Three habits that transform Indian household finances
            </h2>
            <p className="text-sm sm:text-base text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-2">
              Whether you are a college student managing a monthly allowance or a family planning a home downpayment, every tool stays grounded in real numbers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
              <p className="font-mono text-xs font-semibold text-[#0E7C66] dark:text-[#F2B632]">01. Cashflow & Budgets</p>
              <h3 className="font-display text-lg font-semibold">See where every rupee goes</h3>
              <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                Log UPI, card, or salary entries in seconds. Compare monthly category totals against custom limits with interactive donut and trend charts.
              </p>
            </div>

            <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
              <p className="font-mono text-xs font-semibold text-[#0E7C66] dark:text-[#F2B632]">02. SIP, EMI & Goal Ledgers</p>
              <h3 className="font-display text-lg font-semibold">Plan before you commit</h3>
              <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                Test compounding horizons with our SIP calculator, inspect reducing-balance loan interest schedules, and track atomic contributions toward each goal.
              </p>
            </div>

            <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 space-y-3">
              <p className="font-mono text-xs font-semibold text-[#0E7C66] dark:text-[#F2B632]">03. Consent-First AI Coach</p>
              <h3 className="font-display text-lg font-semibold">Plain-language financial clarity</h3>
              <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                Opt in to share only anonymized spending totals with server-side Gemini AI for actionable budgeting suggestions and savings education.
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Calculators Preview */}
        <section id="calculators" className="max-w-7xl mx-auto px-6 py-14 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Interactive Rupee Calculators
              </h2>
              <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
                Try live SIP compounding and reducing-balance EMI simulations immediately—no sign-in required.
              </p>
            </div>

            <div className="inline-flex p-1 rounded-lg bg-[#10231C]/8 dark:bg-[#F3F6F2]/10 self-start">
              <button
                type="button"
                onClick={() => setCalcTab('sip')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  calcTab === 'sip'
                    ? 'bg-white dark:bg-[#14251D] text-[#10231C] dark:text-[#F3F6F2]'
                    : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
                }`}
              >
                SIP Calculator
              </button>
              <button
                type="button"
                onClick={() => setCalcTab('emi')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  calcTab === 'emi'
                    ? 'bg-white dark:bg-[#14251D] text-[#10231C] dark:text-[#F3F6F2]'
                    : 'text-[#10231C]/70 dark:text-[#F3F6F2]/70'
                }`}
              >
                Loan EMI Calculator
              </button>
            </div>
          </div>

          {calcTab === 'sip' ? <SipCalculator compact /> : <EmiCalculator compact />}
        </section>

        {/* Security Architecture */}
        <section id="security" className="max-w-7xl mx-auto px-6 py-14 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
          <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E7C66] dark:text-[#F2B632]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Security & Privacy by Design</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Engineered around financial data isolation
              </h2>
              <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 leading-relaxed">
                ArthaRise stores session identifiers in server-verified HttpOnly cookies rather than browser storage, enforces per-user ownership on every database query, and keeps Gemini API keys strictly on the backend.
              </p>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              {[
                'Scrypt salted password hashing & timing-safe comparison',
                'Optional TOTP two-factor authentication (RFC 6238)',
                'Atomic SQLite transactions for goal contributions',
                'Zod request validation, CSP headers, and rate limits',
              ].map((item) => (
                <div key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0E7C66] dark:text-[#6EE7B7] shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="text-[#10231C]/85 dark:text-[#F3F6F2]/85">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 bg-white dark:bg-[#14251D]">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display font-bold text-base">ArthaRise</p>
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              Personal financial clarity for Indian students, professionals, and families. Educational insights only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/investments')}
              className="text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              SIP Calculator
            </button>
            <button
              type="button"
              onClick={() => navigate('/loans')}
              className="text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              EMI Calculator
            </button>
            <button
              type="button"
              onClick={() => navigate('/privacy')}
              className="text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate('/terms')}
              className="text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigate('/disclaimer')}
              className="text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              Disclaimer
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/75 hover:text-[#0E7C66] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Sign In
            </button>
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
