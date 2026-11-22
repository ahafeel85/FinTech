import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';

type LegalDoc = 'privacy' | 'terms' | 'disclaimer';

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { user, navigate } = useAuth();

  const titles: Record<LegalDoc, string> = {
    privacy: 'Privacy Policy & Data Protection',
    terms: 'Terms of Use',
    disclaimer: 'Financial & AI Education Disclaimer',
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 pb-6">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => navigate(user ? '/dashboard' : '/')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{user ? 'Back to Dashboard' : 'Back to Home'}</span>
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {titles[doc]}
            </h1>
            <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
              Effective Date: November 2026 · ArthaRise Personal Finance Platform
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(['privacy', 'terms', 'disclaimer'] as LegalDoc[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => navigate(`/${tab}`)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  doc === tab
                    ? 'bg-[#0E7C66] text-white'
                    : 'border border-[#10231C]/15 dark:border-[#F3F6F2]/15 hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10'
                }`}
              >
                {tab === 'privacy' ? 'Privacy' : tab === 'terms' ? 'Terms' : 'Disclaimer'}
              </button>
            ))}
          </div>
        </div>

        {doc === 'privacy' && (
          <article className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-[#10231C]/85 dark:text-[#F3F6F2]/85">
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                1. Information You Provide
              </h2>
              <p>
                ArthaRise collects only the information needed to operate your personal INR ledger: your full name, email address, salted scrypt password hash, monthly income baseline, savings goals, transaction records, category budgets, and optional TOTP two-factor authentication settings.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                2. Automatic Transaction Tracker & Sensitive Data Exclusion
              </h2>
              <p>
                When you choose to upload CSV/PDF bank statements or connect the optional Android companion alert bridge, ArthaRise processes only transaction dates, amounts, merchants, payment channels, and reference IDs. Messages containing OTPs, UPI PINs, ATM PINs, CVVs, or passwords are rejected prior to storage and never retained.
              </p>
              <p>
                Optional third-party integrations such as regulated Indian Account Aggregator (FIU) partners or Gmail Read-Only OAuth remain inactive unless explicitly configured by the deployment operator and explicitly consented to by you with selectable duration and instant revocation.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                3. AI Financial Insights & Data Minimization
              </h2>
              <p>
                Server-side Google Gemini AI features run only when you explicitly enable AI consent. Before calling Gemini, ArthaRise strips account credentials, direct user identifiers, and OTP/PIN content, sending only categorized spending aggregates, sanitized merchant labels, and your optional question.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                4. Your Rights: Export, Wipe & Account Deletion
              </h2>
              <p>
                You can export your complete ledger as CSV from Account Settings at any time, revoke AI or sync source permissions with one click, clear all stored transactions/goals/budgets, or permanently delete your account and associated records from Privacy & Security.
              </p>
            </section>
          </article>
        )}

        {doc === 'terms' && (
          <article className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-[#10231C]/85 dark:text-[#F3F6F2]/85">
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                1. Permitted Use
              </h2>
              <p>
                ArthaRise provides personal budgeting, SIP/EMI calculators, goal tracking, and educational cashflow insights for individual and household financial organization in INR (₹). You agree to provide accurate account information and keep your login credentials and authenticator device secure.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                2. Demo Account & User-Uploaded Files
              </h2>
              <p>
                The shared demo account (Aarav Sharma) is provided solely for product exploration and prohibits destructive account edits, password changes, or deletion. For personal accounts, you are responsible for ensuring you have authority to upload any bank statement CSV/PDF or sync device notifications into your workspace.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                3. Service Availability & No Banking Custody
              </h2>
              <p>
                ArthaRise is a read-only personal financial tracking and educational modeling application. It does not hold user funds, initiate UPI/bank transfers, underwrite loans, or execute mutual fund orders.
              </p>
            </section>
          </article>
        )}

        {doc === 'disclaimer' && (
          <article className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-[#10231C]/85 dark:text-[#F3F6F2]/85">
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#0E7C66]/10 border border-[#0E7C66]/25">
              <ShieldCheck className="w-5 h-5 text-[#0E7C66] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs sm:text-sm">
                <strong>Educational Tool Only:</strong> ArthaRise is not a SEBI-registered investment adviser, RBI-licensed bank/NBFC, or certified tax practitioner. Nothing displayed on this platform constitutes personalized investment, legal, or tax advice.
              </p>
            </div>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                SIP & Loan EMI Calculators
              </h2>
              <p>
                SIP projections assume constant monthly compounding at the expected annual return rate you select. Mutual fund and equity investments are subject to market risks and do not guarantee returns. Loan EMI schedules model standard reducing-balance math and exclude lender-specific processing fees, GST, prepayment penalties, or insurance charges.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#10231C] dark:text-[#F3F6F2]">
                AI Categorization & Insights
              </h2>
              <p>
                AI-generated category labels and spending summaries are automated estimates based on your ledger patterns and may occasionally misclassify ambiguous merchant strings. Always confirm uncertain items in the Review Queue and consult a qualified financial advisor before making major investment or borrowing decisions.
              </p>
            </section>
          </article>
        )}
      </main>
    </div>
  );
}
