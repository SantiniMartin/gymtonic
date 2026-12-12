'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import { cn } from './cn';

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
}

export type TabsVariant = 'pills' | 'underline';

export interface TabsProps<T extends string = string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  variant?: TabsVariant;
  ariaLabel?: string;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  variant = 'pills',
  ariaLabel,
  className,
}: TabsProps<T>) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) return;

    const currentIdx = enabled.findIndex((item) => item.id === value);
    if (currentIdx === -1) return;

    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (currentIdx + delta + enabled.length) % enabled.length;
    const nextItem = enabled[nextIdx];
    if (nextItem) onChange(nextItem.id);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex items-center overflow-x-auto overflow-y-hidden',
        variant === 'pills' ? 'gap-2' : 'gap-6 border-b border-border',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value;

        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-45',
              variant === 'pills'
                ? cn(
                    'h-8 rounded-[8px] border px-3.5',
                    active
                      ? 'border-transparent bg-accent text-accent-fg'
                      : 'border-border bg-surface-muted text-text-secondary hover:text-text',
                  )
                : cn(
                    '-mb-px border-b-2 px-1 py-2.5 text-sm',
                    active
                      ? 'border-accent text-text'
                      : 'border-transparent text-text-muted hover:text-text',
                  ),
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'rounded-[5px] px-1.5 py-0.5 font-mono text-[10px]',
                  variant === 'pills' && active
                    ? 'bg-bg-deep/15 text-accent-fg'
                    : 'bg-surface-inset text-text-muted',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
