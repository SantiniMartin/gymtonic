import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: ReactNode;
  statusHint?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  options?: readonly SelectOption[];
  placeholder?: string;
  mono?: boolean;
  containerClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id,
    label,
    statusHint,
    hint,
    error,
    options,
    placeholder,
    mono = false,
    className,
    containerClassName,
    children,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = error ? `${selectId}-error` : undefined;
  const hintId = !error && hint ? `${selectId}-hint` : undefined;

  return (
    <div className={cn('flex w-full flex-col gap-1.5', containerClassName)}>
      {(label || statusHint) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={selectId} className="text-xs font-normal text-text-muted">
              {label}
            </label>
          )}
          {statusHint && (
            <span className="font-mono text-[10px] text-accent-text">{statusHint}</span>
          )}
        </div>
      )}

      <div className="relative flex w-full items-center">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={errorId ?? hintId}
          className={cn(
            'h-11 w-full cursor-pointer appearance-none rounded-[8px] border bg-field pr-9 pl-3.5 text-sm text-text transition-colors focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
            error ? 'border-danger-text/70' : 'border-border',
            mono && 'font-mono text-[13px]',
            className,
          )}
          {...rest}
        >
          {placeholder !== undefined && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 size-4 text-text-muted"
        />
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-xs text-danger-text">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
