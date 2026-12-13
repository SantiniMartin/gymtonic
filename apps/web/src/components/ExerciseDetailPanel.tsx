'use client';

import { useRef, useState } from 'react';
import { ImageOff, Pause, Play, RotateCcw } from 'lucide-react';
import { cn } from '@/components/ui';
import {
  bodyPartLabel,
  equipmentLabel,
  exerciseName,
  exerciseSteps,
  muscleLabel,
  originalName,
} from '@/lib/exercise-i18n';
import type { ExerciseInfo } from '@/lib/routines';

const CONTROL =
  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 font-mono text-[10px] text-text hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent';

/**
 * Reproductor del GIF. Un GIF no se puede pausar, así que la pausa lo reemplaza por un cuadro fijo
 * dibujado en un canvas, y reiniciar vuelve a montar la imagen.
 */
function GifPlayer({ src, name }: { src: string; name: string }) {
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);
  const [failed, setFailed] = useState(false);

  function togglePause() {
    const img = image.current;
    const target = canvas.current;
    if (!paused && img && target) {
      target.width = img.naturalWidth;
      target.height = img.naturalHeight;
      target.getContext('2d')?.drawImage(img, 0, 0);
    }
    setPaused(!paused);
  }

  if (failed) return <NoDemo />;

  return (
    <>
      {/* El GIF viene de ExerciseDB (URL externa): no pasa por el optimizador de Next. */}
      <img
        key={run}
        ref={image}
        src={src}
        alt={`Demostración animada: ${name}`}
        onError={() => setFailed(true)}
        className={cn('size-full object-contain', paused && 'hidden')}
      />
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Demostración en pausa: ${name}`}
        className={cn('size-full object-contain', !paused && 'hidden')}
      />
      <div className="absolute bottom-2.5 left-2.5 flex gap-1 rounded-[7px] bg-surface/90 p-0.5">
        <button type="button" onClick={togglePause} className={CONTROL}>
          {paused ? (
            <Play aria-hidden="true" className="size-3" />
          ) : (
            <Pause aria-hidden="true" className="size-3" />
          )}
          {paused ? 'Reproducir' : 'Pausar'}
        </button>
        <button
          type="button"
          onClick={() => {
            setPaused(false);
            setRun((n) => n + 1);
          }}
          className={CONTROL}
        >
          <RotateCcw aria-hidden="true" className="size-3" />
          Reiniciar
        </button>
      </div>
    </>
  );
}

function NoDemo() {
  return (
    <span className="flex flex-col items-center gap-2 text-sm text-neutral-500">
      <ImageOff aria-hidden="true" className="size-6" />
      Sin demostración disponible
    </span>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-[8px] border px-3 py-2',
        strong
          ? 'border-accent/55 bg-accent-soft text-accent-text'
          : 'border-border bg-surface-inset text-text',
      )}
    >
      <dt className={cn('font-mono text-[10px] uppercase', !strong && 'text-text-muted')}>
        {label}
      </dt>
      <dd className="text-[13px] font-medium">{value}</dd>
    </div>
  );
}

const list = (values: string[], label: (v: string) => string): string =>
  values.length > 0 ? values.map(label).join(', ') : '—';

/**
 * Ficha completa de un ejercicio del catálogo (Figma 20): GIF, músculos, equipamiento y pasos.
 * Sirve como columna derecha en desktop y dentro del bottom-sheet en móvil.
 */
export function ExerciseDetailPanel({ exercise }: { exercise: ExerciseInfo }) {
  const name = exerciseName(exercise);
  const original = originalName(exercise);
  const steps = exerciseSteps(exercise);

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[11px] text-text-muted uppercase">
            Demostración del ejercicio
          </p>
          <span className="rounded-[5px] bg-accent px-2 py-0.5 font-mono text-[11px] font-bold text-accent-fg">
            #{exercise.externalId}
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-medium text-text">{name}</h2>
        {original && <p className="font-mono text-[13px] text-accent-text">{original}</p>}
      </div>

      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[12px] border border-accent/35 bg-white">
        {exercise.gifUrl ? (
          <GifPlayer key={exercise.externalId} src={exercise.gifUrl} name={name} />
        ) : (
          <NoDemo />
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2">
        <Fact strong label="Músculo primario" value={list(exercise.targetMuscles, muscleLabel)} />
        <Fact label="Músculos secundarios" value={list(exercise.secondaryMuscles, muscleLabel)} />
        <Fact label="Equipamiento" value={list(exercise.equipments, equipmentLabel)} />
        <Fact label="Parte del cuerpo" value={list(exercise.bodyParts, bodyPartLabel)} />
      </dl>

      {steps.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[11px] text-text-muted uppercase">
            Instrucciones técnicas paso a paso
          </p>
          <ol className="flex flex-col gap-2">
            {steps.map((step, i) => (
              <li
                key={i}
                className="flex items-start gap-3 rounded-[8px] bg-surface-inset px-2.5 py-2 text-xs leading-[1.45] text-text"
              >
                <span
                  aria-hidden="true"
                  className="rounded-[5px] bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] text-accent-text"
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
