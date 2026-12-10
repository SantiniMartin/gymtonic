'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { cn } from './cn';

export interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className={cn(
        'inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-surface-muted px-3 text-xs font-medium text-text transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent',
        className,
      )}
    >
      {isDark ? (
        <>
          <Sun className="size-3.5 text-accent-text" />
          <span>Modo claro</span>
        </>
      ) : (
        <>
          <Moon className="size-3.5 text-accent-text" />
          <span>Modo oscuro</span>
        </>
      )}
    </button>
  );
}
