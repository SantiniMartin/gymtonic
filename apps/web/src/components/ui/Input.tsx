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
  /** `lg`: campo de 52px con etiqueta de 14px, usado en las pantallas de acceso (Figma 01–03). */
  fieldSize?: 'md' | 'lg';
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
    fieldSize = 'md',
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
  const isLarge = fieldSize === 'lg';

  return (
    <div className={cn('flex w-full flex-col', isLarge ? 'gap-2' : 'gap-1.5', containerClassName)}>
      {(label || statusHint) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={inputId}
              className={cn(
                'font-normal',
                isLarge ? 'text-sm text-text' : 'text-xs text-text-muted',
              )}
            >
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
          'flex w-full items-center gap-2 rounded-[8px] border bg-field transition-colors focus-within:border-accent',
          isLarge ? 'h-[52px] px-4' : 'h-11 px-3.5',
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
