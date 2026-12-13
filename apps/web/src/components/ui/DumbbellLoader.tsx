import { cn } from './cn';

export type DumbbellLoaderSize = 'sm' | 'md' | 'lg';

export interface DumbbellLoaderProps {
  label?: string | null;
  size?: DumbbellLoaderSize;
  fullScreen?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<DumbbellLoaderSize, string> = {
  sm: 'size-12',
  md: 'size-16',
  lg: 'size-24', // 96x96px exacto del nodo Figma `18:2` (Loading · Mancuerna)
};

export function DumbbellLoader({
  label = 'Cargando…',
  size = 'lg',
  fullScreen = false,
  className,
}: DumbbellLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-6',
        fullScreen && 'fixed inset-0 z-50 bg-bg-deep/92 backdrop-blur-xs',
        className,
      )}
    >
      <div className={cn('gt-dumbbell-spin relative shrink-0', SIZE_CLASSES[size])}>
        <img
          src="/assets/dumbbell-loader.png"
          alt=""
          width={288}
          height={288}
          className="pointer-events-none size-full object-contain select-none"
        />
      </div>
      {label ? (
        <p className="font-display text-base font-bold text-text">{label}</p>
      ) : (
        <span className="sr-only">Cargando…</span>
      )}
    </div>
  );
}
