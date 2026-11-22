import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/ui/AppShell.tsx';
import { Navbar } from '../components/ui/Navbar.tsx';
import { SipCalculator } from '../components/calculators/SipCalculator.tsx';

export function InvestmentsPage() {
  const { user, navigate } = useAuth();

  const content = (
    <div className="space-y-6">
      <SipCalculator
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
          <h3 className="font-display text-base font-semibold">Power of Rupee-Cost Averaging</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            Investing a fixed amount monthly buys more units when market prices dip and fewer when markets peak, smoothing volatility over 5–15 year horizons.
          </p>
        </div>
        <div>
          <h3 className="font-display text-base font-semibold">Start Early, Step Up Gradually</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            Compounding accelerates steeply in later years. Extending a SIP by just 5 years often contributes more wealth than doubling the monthly amount late.
          </p>
        </div>
        <div>
          <h3 className="font-display text-base font-semibold">Align Horizons to Risk</h3>
          <p className="text-sm text-[#10231C]/75 dark:text-[#F3F6F2]/75 mt-1.5 leading-relaxed">
            Keep short-term goals under 3 years in safer liquid or debt instruments, and reserve equity mutual fund SIPs for long-term wealth creation.
          </p>
        </div>
      </section>
    </div>
  );

  if (user) {
    return (
      <AppShell
        title="SIP Investment Calculator"
        subtitle="Estimate systematic monthly mutual fund compounding and compare investment horizons in INR."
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
