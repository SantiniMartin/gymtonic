'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { ExerciseDetailPanel } from '@/components/ExerciseDetailPanel';
import {
  Alert,
  Button,
  Card,
  cn,
  Drawer,
  DumbbellLoader,
  Pagination,
  Select,
} from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import {
  bodyPartLabel,
  equipmentLabel,
  exerciseName,
  muscleLabel,
  originalName,
} from '@/lib/exercise-i18n';
import {
  EMPTY_QUERY,
  exercisesPath,
  hasFilters,
  PAGE_SIZE,
  type ExerciseFilterOptions,
  type ExercisePage,
  type ExerciseQuery,
} from '@/lib/exercises';
import type { ExerciseInfo } from '@/lib/routines';

const DESKTOP = '(min-width: 1024px)';
const SEARCH_DEBOUNCE_MS = 350;

const NO_OPTIONS: ExerciseFilterOptions = { bodyParts: [], equipments: [], targetMuscles: [] };

/** Respuesta asociada a la consulta que la pidió: si no coinciden, todavía se está cargando. */
type Result = { path: string } & ({ data: ExercisePage } | { error: string });

const toOptions = (values: string[], label: (v: string) => string, all: string) => [
  { value: '', label: all },
  ...values
    .map((value) => ({ value, label: label(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')),
];

function ExerciseCard({
  exercise,
  selected,
  onSelect,
}: {
  exercise: ExerciseInfo;
  selected: boolean;
  onSelect: () => void;
}) {
  const muscle = exercise.targetMuscles[0];
  const equipment = exercise.equipments[0];
  const bodyPart = exercise.bodyParts[0];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex w-full cursor-pointer flex-col gap-2.5 rounded-[14px] border-2 p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent',
        selected
          ? 'border-accent bg-accent-soft/30'
          : 'border-border bg-surface hover:border-border-strong',
      )}
    >
      <span className="relative block h-32 w-full overflow-hidden rounded-[10px] border border-border bg-white">
        {exercise.gifUrl && (
          // GIF externo de ExerciseDB: no pasa por el optimizador de Next.
          <img src={exercise.gifUrl} alt="" loading="lazy" className="size-full object-contain" />
        )}
        <span
          className={cn(
            'absolute top-2 left-2 rounded-[6px] px-2 py-1 font-mono text-[11px] font-medium',
            selected ? 'bg-accent text-accent-fg' : 'bg-surface/95 text-text',
          )}
        >
          #{exercise.externalId}
        </span>
      </span>
      <span className="block min-w-0">
        <span className="block text-[15px] leading-5 font-medium text-text">
          {exerciseName(exercise)}
        </span>
        <span className="mt-0.5 block font-mono text-[11px] text-text-muted">
          {[originalName(exercise), 'ExerciseDB'].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="flex flex-wrap gap-2 text-[11px]">
        {muscle && (
          <span className="rounded-[6px] bg-accent-soft px-2.5 py-1 font-medium text-accent-text">
            {muscleLabel(muscle)}
          </span>
        )}
        {equipment && (
          <span className="rounded-[6px] bg-surface-muted px-2.5 py-1 text-text-secondary">
            {equipmentLabel(equipment)}
          </span>
        )}
        {bodyPart && (
          <span className="rounded-[6px] bg-surface-muted px-2.5 py-1 text-text-muted">
            {bodyPartLabel(bodyPart)}
          </span>
        )}
      </span>
    </button>
  );
}

/** Biblioteca de ejercicios (Figma 20), compartida por el socio y el entrenador. */
export function ExerciseCatalog() {
  const [options, setOptions] = useState<ExerciseFilterOptions>(NO_OPTIONS);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState<ExerciseQuery>(EMPTY_QUERY);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    api<ExerciseFilterOptions>('/exercises/filters')
      .then(setOptions)
      // Sin filtros el catálogo sigue siendo usable: los selectores quedan solo con "Todos".
      .catch(() => setOptions(NO_OPTIONS));
  }, []);

  useEffect(() => {
    const value = search.trim();
    const timer = setTimeout(() => {
      setQuery((q) => (q.search === value ? q : { ...q, search: value, page: 1 }));
    }, SEARCH_DEBOUNCE_MS);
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
          setResult({
            path,
            error: describeApiError(err, 'No se pudo cargar el catálogo.'),
          });
        }
      });
    return () => {
      stale = true;
    };
  }, [path, retry]);

  const loading = result?.path !== path;
  const data = !loading && result && 'data' in result ? result.data : null;
  const error = !loading && result && 'error' in result ? result.error : null;
  const items = data?.items ?? [];
  const selected = items.find((e) => e.externalId === selectedId) ?? items[0] ?? null;

  const setFilter = (field: 'bodyPart' | 'target' | 'equipment', value: string) =>
    setQuery((q) => ({ ...q, [field]: value, page: 1 }));

  function select(exercise: ExerciseInfo) {
    setSelectedId(exercise.externalId);
    if (!window.matchMedia(DESKTOP).matches) setSheetOpen(true);
  }

  function clearFilters() {
    setSearch('');
    setQuery(EMPTY_QUERY);
  }

  return (
    <section className="flex min-h-dvh w-full flex-col gap-5 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="pr-12 md:pr-0">
        <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.01em] text-text lg:text-4xl">
          Biblioteca de ejercicios
        </h1>
        <p className="mt-1.5 text-sm text-text-muted">
          Consultá técnica, músculos trabajados y demostraciones animadas de ExerciseDB
        </p>
      </header>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex h-11 flex-1 items-center gap-2.5 rounded-[8px] border border-border bg-field px-3.5 focus-within:border-accent">
          <Search aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar ejercicio"
            placeholder="Buscar en español o inglés (ej. sentadilla)…"
            className="w-full min-w-0 bg-transparent text-[13px] text-text placeholder:text-text-muted focus:outline-none"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3 xl:w-[680px]">
          <Select
            aria-label="Parte del cuerpo"
            value={query.bodyPart}
            onChange={(e) => setFilter('bodyPart', e.target.value)}
            options={toOptions(options.bodyParts, bodyPartLabel, 'Parte del cuerpo: Todas')}
          />
          <Select
            aria-label="Músculo principal"
            value={query.target}
            onChange={(e) => setFilter('target', e.target.value)}
            options={toOptions(options.targetMuscles, muscleLabel, 'Músculo principal: Todos')}
          />
          <Select
            aria-label="Equipamiento"
            value={query.equipment}
            onChange={(e) => setFilter('equipment', e.target.value)}
            options={toOptions(options.equipments, equipmentLabel, 'Equipamiento: Todos')}
          />
        </div>
      </div>

      {loading ? (
        <DumbbellLoader label="Cargando ejercicios…" size="md" className="py-20" />
      ) : error ? (
        <Alert variant="danger">
          <p>{error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() => {
              setResult(null);
              setRetry((n) => n + 1);
            }}
          >
            Reintentar
          </Button>
        </Alert>
      ) : items.length === 0 ? (
        <Card padding="lg" className="text-center">
          <p className="font-display text-lg font-medium text-text">No encontramos ejercicios</p>
          <p className="mt-1 text-sm text-text-muted">
            {hasFilters(query)
              ? 'Probá con otro nombre o quitá algún filtro.'
              : 'El catálogo todavía no tiene ejercicios cargados.'}
          </p>
          {hasFilters(query) && (
            <Button variant="secondary" className="mt-4" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_476px]">
          <div className="flex min-w-0 flex-col gap-4">
            <ul
              aria-label="Ejercicios"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
            >
              {items.map((exercise) => (
                <li key={exercise.externalId}>
                  <ExerciseCard
                    exercise={exercise}
                    selected={selected?.externalId === exercise.externalId}
                    onSelect={() => select(exercise)}
                  />
                </li>
              ))}
            </ul>
            <Pagination
              page={query.page}
              totalPages={Math.ceil((data?.total ?? 0) / PAGE_SIZE)}
              totalItems={data?.total}
              pageSize={PAGE_SIZE}
              onPageChange={(page) => setQuery((q) => ({ ...q, page }))}
            />
          </div>

          <aside className="hidden lg:block" aria-label="Detalle del ejercicio">
            {selected && (
              <Card padding="lg">
                <ExerciseDetailPanel exercise={selected} />
              </Card>
            )}
          </aside>
        </div>
      )}

      <Drawer
        open={sheetOpen && selected !== null}
        onClose={() => setSheetOpen(false)}
        placement="bottom"
        title="Ficha del ejercicio"
      >
        {selected && <ExerciseDetailPanel exercise={selected} />}
      </Drawer>
    </section>
  );
}
