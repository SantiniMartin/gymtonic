import { Check } from 'lucide-react';
import type { PasswordLevel, PasswordStrength } from '@/lib/password-strength';
import { cn } from '@/components/ui';

const BAR_COLOR: Record<PasswordLevel, string> = {
  empty: 'bg-transparent',
  weak: 'bg-danger-text',
  medium: 'bg-warning-text',
  strong: 'bg-accent-text',
};

/** Medidor de seguridad de la contraseña (Figma 03 y 23): barra, nivel y requisitos cumplidos. */
export function PasswordStrengthMeter({
  strength,
  id,
}: {
  strength: PasswordStrength;
  /** Para enlazarlo con el campo vía `aria-describedby`. */
  id?: string;
}) {
  return (
    <div id={id} className="flex flex-col gap-2.5" aria-live="polite">
      <div className="flex items-start justify-between gap-2.5 text-[13px] leading-[1.45] text-text-muted">
        <span>Nivel de seguridad</span>
        <span className="whitespace-nowrap">
          {strength.label} ({strength.metCount}/{strength.rules.length} requisitos)
        </span>
      </div>
      <div className="h-0.5 w-full overflow-hidden rounded-[3px] bg-border">
        <div
          className={cn('h-full rounded-[3px] transition-[width]', BAR_COLOR[strength.level])}
          style={{ width: `${(strength.metCount / strength.rules.length) * 100}%` }}
        />
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-[1.45]">
        {strength.rules.map((rule) => (
          <li
            key={rule.id}
            className={cn(
              'flex items-center gap-1',
              rule.met ? 'text-text-secondary' : 'text-text-muted',
            )}
          >
            <Check
              aria-hidden="true"
              className={cn('size-3', rule.met ? 'text-accent-text' : 'opacity-30')}
            />
            <span>
              {rule.label}
              <span className="sr-only">{rule.met ? ' (cumplido)' : ' (pendiente)'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
