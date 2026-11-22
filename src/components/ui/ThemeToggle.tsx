import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useAuth();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={() => {
        void toggleTheme();
      }}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3 py-2 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-white dark:bg-[#14251D] text-xs font-medium text-[#10231C] dark:text-[#F3F6F2] hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E7C66] ${className}`}
    >
      {isDark ? <Sun className="w-4 h-4 text-[#F2B632]" aria-hidden="true" /> : <Moon className="w-4 h-4 text-[#0E7C66]" aria-hidden="true" />}
      <span>{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
