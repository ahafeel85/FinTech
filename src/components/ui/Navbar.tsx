import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';

export function Navbar() {
  const { user, navigate } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const goSection = (hash: string) => {
    setMobileOpen(false);
    navigate('/');
    setTimeout(() => {
      const el = document.querySelector(hash);
      el?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-[#F3F6F2]/95 dark:bg-[#0B1712]/95 backdrop-blur-sm border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 transition-colors">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single clean text wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setMobileOpen(false);
            navigate('/');
          }}
          className="font-display text-xl font-bold tracking-tight text-[#10231C] dark:text-[#F3F6F2] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E7C66]"
        >
          ArthaRise
        </a>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#10231C]/75 dark:text-[#F3F6F2]/80">
          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              goSection('#features');
            }}
            className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] transition-colors whitespace-nowrap shrink-0"
          >
            Features
          </a>
          <a
            href="/investments"
            onClick={(e) => {
              e.preventDefault();
              navigate('/investments');
            }}
            className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] transition-colors whitespace-nowrap shrink-0"
          >
            Calculators
          </a>
          <a
            href="#security"
            onClick={(e) => {
              e.preventDefault();
              goSection('#security');
            }}
            className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] transition-colors whitespace-nowrap shrink-0"
          >
            Security
          </a>
          <a
            href={user ? '/dashboard' : '/login'}
            onClick={(e) => {
              e.preventDefault();
              navigate(user ? '/dashboard' : '/login');
            }}
            className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Workspace' : 'Sign In'}
          </a>
        </nav>

        {/* Zone 3: Single primary CTA action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate(user ? '/dashboard' : '/signup')}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0E7C66] text-white text-sm font-semibold hover:bg-[#0B6654] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E7C66]"
          >
            {user ? 'Open Dashboard' : 'Get Started'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 text-[#10231C] dark:text-[#F3F6F2]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 bg-[#F3F6F2] dark:bg-[#0B1712] px-6 py-4 space-y-2">
          <button
            type="button"
            onClick={() => goSection('#features')}
            className="block w-full text-left py-2.5 text-sm font-medium text-[#10231C] dark:text-[#F3F6F2]"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('/investments');
            }}
            className="block w-full text-left py-2.5 text-sm font-medium text-[#10231C] dark:text-[#F3F6F2]"
          >
            Calculators
          </button>
          <button
            type="button"
            onClick={() => goSection('#security')}
            className="block w-full text-left py-2.5 text-sm font-medium text-[#10231C] dark:text-[#F3F6F2]"
          >
            Security
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate(user ? '/dashboard' : '/login');
            }}
            className="block w-full text-left py-2.5 text-sm font-medium text-[#0E7C66] dark:text-[#F2B632]"
          >
            {user ? 'Open Workspace' : 'Sign In'}
          </button>
        </div>
      )}
    </header>
  );
}
