import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';
import { EmiCalculator } from '../components/calculators/EmiCalculator.tsx';

export function LoansPage() {
  const { user, navigate } = useAuth();

  const content = (
    <div className="space-y-6">
      <EmiCalculator
        onAskAi={
          user
            ? () => {
                navigate('/insights');
              }
            : undefined
        }
      />

      <section className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <h3 className="font-display text-base font-semibold">Front-Loaded Interest</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            In reducing-balance loans, the early years of EMIs pay off mostly interest. Making even one extra EMI payment per year early on cuts tenure substantially.
          </p>
        </div>
        <div>
          <h3 className="font-display text-base font-semibold">Keep Total EMIs Under 35–40%</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            A balanced debt-to-income ratio leaves breathing room for emergencies and monthly SIP goals without straining cashflow.
          </p>
        </div>
        <div>
          <h3 className="font-display text-base font-semibold">Compare Total Interest, Not Just EMI</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            Stretching tenure lowers monthly EMI but sharply increases total interest paid. Inspect the amortization table before choosing a tenure.
          </p>
        </div>
      </section>
    </div>
  );

  if (user) {
    return (
      <AppShell
        title="Loan EMI Calculator"
        subtitle="Inspect reducing-balance monthly installments, principal vs interest splits, and yearly amortization."
      >
        {content}
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">{content}</main>
    </div>
  );
}
