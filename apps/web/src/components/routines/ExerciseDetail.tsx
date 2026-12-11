import { ImageOff } from 'lucide-react';
import { cleanStep, label, type RoutineExercise } from '@/lib/routines';
import { cn } from '@/components/ui';

function Chip({ children, strong }: { children: string; strong?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[6px] px-2.5 py-1 text-xs',
        strong
          ? 'bg-accent-soft font-medium text-accent-text'
          : 'border border-border bg-surface-muted text-text-secondary',
      )}
    >
      {children}
    </span>
  );
}

/**
 * Ficha del ejercicio: GIF, músculos, pasos y recomendación del entrenador. La usan el panel
 * derecho de escritorio (Figma 06) y el bottom-sheet de móvil (M03).
 */
export function ExerciseDetail({ item }: { item: RoutineExercise }) {
  const { exercise } = item;
  const main = exercise.targetMuscles[0];
  const secondary = [...exercise.secondaryMuscles];
  const equipment = exercise.equipments[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[12px] border border-border bg-white">
        {exercise.gifUrl ? (
          // El GIF viene de ExerciseDB (URL externa): no pasa por el optimizador de Next.
          <img
            src={exercise.gifUrl}
            alt={`Demostración animada: ${exercise.name}`}
            className="size-full object-contain"
            loading="lazy"
          />
        ) : (
          <span className="flex flex-col items-center gap-2 text-sm text-neutral-500">
            <ImageOff aria-hidden="true" className="size-6" />
            Sin demostración disponible
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {main && <Chip strong>{`Músculo principal: ${label(main)}`}</Chip>}
        {secondary.length > 0 && <Chip>{`Secundarios: ${secondary.map(label).join(' · ')}`}</Chip>}
        {equipment && <Chip>{`Equipo: ${label(equipment)}`}</Chip>}
      </div>

      {exercise.instructions.length > 0 && (
        <ol className="flex flex-col gap-2">
          {exercise.instructions.map((step, i) => (
            <li
              key={i}
              className="flex gap-3 rounded-[10px] border border-border bg-surface-inset p-3 text-sm text-text-secondary"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] bg-accent-soft font-mono text-xs text-accent-text"
              >
                {i + 1}
              </span>
              <span>{cleanStep(step)}</span>
            </li>
          ))}
        </ol>
      )}

      {item.notes && (
        <div className="rounded-[10px] border border-accent/40 bg-accent-soft/40 p-3.5">
          <p className="font-mono text-[11px] tracking-[0.08em] text-accent-text uppercase">
            Tu entrenador te recomienda
          </p>
          <p className="mt-1 text-sm font-medium text-text">“{item.notes}”</p>
        </div>
      )}
    </div>
  );
}
