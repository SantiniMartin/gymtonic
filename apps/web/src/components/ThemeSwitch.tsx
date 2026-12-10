'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { cn } from '@/components/ui';

/** Selector luna/sol del pie del sidebar (Figma: "Alternar tema", 110×36). */
export function ThemeSwitch({
  className,
  tone = 'surface',
}: {
  className?: string;
  /** `muted` para cuando va sobre una superficie (por ejemplo, dentro de un modal). */
  tone?: 'surface' | 'muted';
}) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className={cn(
        'inline-flex h-9 w-[110px] shrink-0 cursor-pointer items-center gap-[5px] rounded-[8px] px-1.5 text-left focus-visible:outline-2 focus-visible:outline-accent',
        tone === 'muted' ? 'bg-surface-muted' : 'bg-surface',
        className,
      )}
    >
      <span className="flex items-center" aria-hidden="true">
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-[6px]',
            isDark ? 'bg-accent text-accent-fg' : 'text-text-muted',
          )}
        >
          <Moon className="size-3.5" />
        </span>
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-[6px]',
            !isDark ? 'bg-accent text-accent-fg' : 'text-text-muted',
          )}
        >
          <Sun className="size-3.5" />
        </span>
      </span>
      <span className="text-[11px] whitespace-nowrap text-text">{isDark ? 'Oscuro' : 'Claro'}</span>
    </button>
  );
}
