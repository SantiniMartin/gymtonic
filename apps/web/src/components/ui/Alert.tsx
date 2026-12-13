import type { HTMLAttributes, ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from './cn';

export type AlertVariant = 'success' | 'danger' | 'warning' | 'info';

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  variant?: AlertVariant;
  title?: ReactNode;
}

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  success: 'bg-success-bg text-success-text border-success-text/25',
  danger: 'bg-danger-bg text-danger-text border-danger-text/25',
  warning: 'bg-warning-bg text-warning-text border-warning-text/25',
  info: 'bg-info-bg text-info-text border-info-text/25',
};

const ICONS = {
  success: CircleCheck,
  danger: CircleAlert,
  warning: TriangleAlert,
  info: Info,
} as const;

/** Mensaje de estado en línea (errores de formulario, confirmaciones, avisos). */
export function Alert({ variant = 'info', title, className, children, ...rest }: AlertProps) {
  const Icon = ICONS[variant];
  return (
    <div
      role={variant === 'danger' || variant === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-[10px] border px-3.5 py-3 text-sm',
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(Boolean(title) && 'opacity-90')}>{children}</div>}
      </div>
    </div>
  );
}
