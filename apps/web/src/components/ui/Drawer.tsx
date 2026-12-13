'use client';

import { useEffect, useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

export type DrawerPlacement = 'right' | 'bottom';
export type DrawerSize = 'md' | 'lg' | 'xl';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  placement?: DrawerPlacement;
  size?: DrawerSize;
  closeOnBackdrop?: boolean;
  className?: string;
}

const RIGHT_WIDTH_CLASSES: Record<DrawerSize, string> = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  placement = 'right',
  size = 'lg',
  closeOnBackdrop = true,
  className,
}: DrawerProps) {
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isBottom = placement === 'bottom';

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex',
        isBottom ? 'items-end justify-center' : 'items-stretch justify-end',
      )}
    >
      <div
        aria-hidden="true"
        onClick={closeOnBackdrop ? onClose : undefined}
        className="fixed inset-0 bg-overlay backdrop-blur-xs"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        className={cn(
          'relative z-10 flex flex-col overflow-hidden bg-surface shadow-2xl',
          isBottom
            ? 'max-h-[88vh] w-full rounded-t-[20px] border-t border-border-strong'
            : cn('h-full w-full border-l border-border-strong', RIGHT_WIDTH_CLASSES[size]),
          className,
        )}
      >
        {isBottom && (
          <div className="flex justify-center pt-2.5 pb-1">
            <span aria-hidden="true" className="h-1 w-10 rounded-full bg-border-strong" />
          </div>
        )}

        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-semibold text-text">
              {title}
            </h2>
            {subtitle && (
              <p id={subtitleId} className="mt-0.5 text-xs text-text-muted">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 text-sm text-text">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-border bg-surface-alt px-6 py-3.5">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}
