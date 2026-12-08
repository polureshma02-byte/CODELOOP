import { Moon, Sun } from 'lucide-react';

interface FloatingThemeToggleProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
}

export function FloatingThemeToggle({ theme, onToggle }: FloatingThemeToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 shadow-md hover:shadow-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 dark:hover:border-indigo-500 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 whitespace-nowrap"
    >
      {theme === 'dark' ? (
        <>
          <Sun className="w-4 h-4 text-amber-400" />
          <span>Light Mode</span>
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-indigo-600" />
          <span>Dark Mode</span>
        </>
      )}
    </button>
  );
}
