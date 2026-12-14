'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExerciseDetailPanel } from '@/components/ExerciseDetailPanel';
import { Alert, Button, Input, Modal, Pagination, Select } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { bodyPartLabel, equipmentLabel, exerciseName, muscleLabel } from '@/lib/exercise-i18n';
import {
  EMPTY_QUERY,
  exercisesPath,
  PAGE_SIZE,
  type ExerciseFilterOptions,
  type ExercisePage,
  type ExerciseQuery,
} from '@/lib/exercises';
import type { ExerciseInfo } from '@/lib/routines';

const NO_OPTIONS: ExerciseFilterOptions = { bodyParts: [], equipments: [], targetMuscles: [] };

const options = (values: string[], label: (v: string) => string, all: string) => [
  { value: '', label: all },
  ...values
    .map((value) => ({ value, label: label(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')),
];

type Result = { path: string } & ({ data: ExercisePage } | { error: string });

/** Buscador del catálogo dentro del constructor (Figma 11). */
export function CatalogPicker({ onAdd }: { onAdd: (exercise: ExerciseInfo) => void }) {
  const [filters, setFilters] = useState<ExerciseFilterOptions>(NO_OPTIONS);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState<ExerciseQuery>(EMPTY_QUERY);
  const [result, setResult] = useState<Result | null>(null);
  const [preview, setPreview] = useState<ExerciseInfo | null>(null);
  // Estable: Modal restaura el scroll de la página según cuándo cambia `onClose`.
  const closePreview = useCallback(() => setPreview(null), []);

  useEffect(() => {
    api<ExerciseFilterOptions>('/exercises/filters')
      .then(setFilters)
      .catch(() => setFilters(NO_OPTIONS));
  }, []);

  useEffect(() => {
    const value = search.trim();
    const timer = setTimeout(() => {
      setQuery((q) => (q.search === value ? q : { ...q, search: value, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const path = exercisesPath(query);
  useEffect(() => {
    let stale = false;
    api<ExercisePage>(path)
      .then((data) => {
        if (!stale) setResult({ path, data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ path, error: describeApiError(err, 'No se pudo cargar el catálogo.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [path]);

  const data = result && 'data' in result ? result.data : null;
  const error = result?.path === path && 'error' in result ? result.error : null;
  const setFilter = (field: 'bodyPart' | 'target' | 'equipment', value: string) =>
    setQuery((q) => ({ ...q, [field]: value, page: 1 }));

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <p className="text-xs tracking-[0.06em] text-text-muted">Catálogo ExerciseDB</p>
        <h2 className="font-display text-2xl leading-tight font-medium text-text">
          Buscar y sumar ejercicios
        </h2>
      </div>
      <Input
        aria-label="Buscar ejercicio"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar en español o inglés (ej. sentadilla)…"
      />
      <div className="grid gap-2">
        <Select
          aria-label="Parte del cuerpo"
          value={query.bodyPart}
          onChange={(e) => setFilter('bodyPart', e.target.value)}
          options={options(filters.bodyParts, bodyPartLabel, 'Parte del cuerpo: Todas')}
        />
        <Select
          aria-label="Músculo objetivo"
          value={query.target}
          onChange={(e) => setFilter('target', e.target.value)}
          options={options(filters.targetMuscles, muscleLabel, 'Músculo objetivo: Todos')}
        />
        <Select
          aria-label="Equipamiento"
          value={query.equipment}
          onChange={(e) => setFilter('equipment', e.target.value)}
          options={options(filters.equipments, equipmentLabel, 'Equipamiento: Todos')}
        />
      </div>

      {error ? (
        <Alert variant="danger">{error}</Alert>
      ) : !data ? (
        <p className="py-6 text-center text-sm text-text-muted">Cargando ejercicios…</p>
      ) : data.items.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">No hay ejercicios que coincidan.</p>
      ) : (
        <ul aria-label="Resultados del catálogo">
          {data.items.map((exercise) => (
            <li key={exercise.externalId} className="flex gap-3 border-b border-border py-3.5">
              <span className="size-12 shrink-0 overflow-hidden rounded-[8px] bg-white">
                {exercise.gifUrl && (
                  // GIF externo de ExerciseDB: no pasa por el optimizador de Next.
                  <img
                    src={exercise.gifUrl}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-text">{exerciseName(exercise)}</p>
                <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                  {[
                    exercise.targetMuscles[0] && muscleLabel(exercise.targetMuscles[0]),
                    exercise.equipments[0] && equipmentLabel(exercise.equipments[0]),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPreview(exercise)}
                    aria-label={`Ver ejercicio ${exerciseName(exercise)}`}
                  >
                    Ver ejercicio
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onAdd(exercise)}
                    aria-label={`Sumar ${exerciseName(exercise)}`}
                  >
                    + Sumar
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {data && data.total > PAGE_SIZE && (
        <Pagination
          page={query.page}
          totalPages={Math.ceil(data.total / PAGE_SIZE)}
          onPageChange={(page) => setQuery((q) => ({ ...q, page }))}
        />
      )}

      {preview && (
        <Modal open onClose={closePreview} title="Demostración del ejercicio">
          <div className="flex flex-col gap-4">
            <ExerciseDetailPanel exercise={preview} />
            <Button
              fullWidth
              onClick={() => {
                onAdd(preview);
                setPreview(null);
              }}
            >
              + Sumar al día
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
