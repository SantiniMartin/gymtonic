import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: ReactNode;
  statusHint?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
  mono?: boolean;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    statusHint,
    hint,
    error,
    leftAddon,
    rightAddon,
    mono = false,
    className,
    containerClassName,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = !error && hint ? `${inputId}-hint` : undefined;

  return (
    <div className={cn('flex w-full flex-col gap-1.5', containerClassName)}>
      {(label || statusHint) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={inputId} className="text-xs font-normal text-text-muted">
              {label}
            </label>
          )}
          {statusHint && (
            <span className="font-mono text-[10px] text-accent-text">{statusHint}</span>
          )}
        </div>
      )}

      <div
        className={cn(
          'flex h-11 w-full items-center gap-2 rounded-[8px] border bg-field px-3.5 transition-colors focus-within:border-accent',
          error ? 'border-danger-text/70' : 'border-border',
        )}
      >
        {leftAddon && <span className="shrink-0 text-text-muted">{leftAddon}</span>}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={errorId ?? hintId}
          className={cn(
            'h-full w-full min-w-0 bg-transparent text-sm text-text placeholder:text-text-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
            mono && 'font-mono text-[13px]',
            className,
          )}
          {...rest}
        />
        {rightAddon && <span className="shrink-0 text-text-muted">{rightAddon}</span>}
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
