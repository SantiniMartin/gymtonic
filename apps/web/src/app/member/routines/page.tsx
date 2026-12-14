'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, History } from 'lucide-react';
import { ExerciseDetail } from '@/components/routines/ExerciseDetail';
import { HistoryDrawer } from '@/components/routines/HistoryDrawer';
import { Alert, Button, Card, cn, Drawer } from '@/components/ui';
import { bodyPartLabel, equipmentLabel, exerciseName, muscleLabel } from '@/lib/exercise-i18n';
import { api, apiBlob, describeApiError } from '@/lib/api';
import { saveBlob } from '@/lib/download';
import { localDateKey, formatShortDate } from '@/lib/home';
import { enqueueCheck, isNetworkError } from '@/lib/offline-checks';
import { CHECKS_SYNCED_EVENT } from '@/components/routines/OfflineSync';
import {
  addDays,
  buildSessions,
  defaultDay,
  dayProgress,
  fetchChecks,
  formatCarga,
  formatRest,
  isExerciseDone,
  newClientId,
  percent,
  type CheckItem,
  type Routine,
  type RoutineDay,
  type RoutineExercise,
} from '@/lib/routines';

const DESKTOP = '(min-width: 1024px)';

/** Una rutina que empieza más adelante igual puede marcarse hoy: el rango nunca arranca después. */
const checksFrom = (startDate: string, today: string) => (startDate < today ? startDate : today);

/** Mis rutinas (Figma 06, 21, M02 y M03). */
export default function MemberRoutinesPage() {
  const [today] = useState(() => new Date());
  const todayKey = localDateKey(today);

  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [routineId, setRoutineId] = useState<string | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api<Routine[]>('/me/routines');
        const first = list[0];
        const loaded = first
          ? await fetchChecks(checksFrom(first.startDate, todayKey), todayKey)
          : [];
        if (cancelled) return;
        setRoutines(list);
        setChecks(loaded);
        if (first) {
          setRoutineId(first.id);
          setDayId(defaultDay(first, new Date())?.id ?? null);
        }
      } catch (err) {
        if (!cancelled) setLoadError(describeApiError(err, 'No se pudieron cargar tus rutinas.'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [todayKey]);

  const routine = routines?.find((r) => r.id === routineId) ?? null;
  const routineStart = routine?.startDate ?? null;
  useEffect(() => {
    if (!routineStart) return;
    async function reload() {
      try {
        setChecks(await fetchChecks(checksFrom(routineStart!, todayKey), todayKey));
      } catch {
        // Si falla, se conservan los checks que ya están en pantalla.
      }
    }
    window.addEventListener(CHECKS_SYNCED_EVENT, reload);
    return () => window.removeEventListener(CHECKS_SYNCED_EVENT, reload);
  }, [routineStart, todayKey]);
  const days = useMemo(
    () => (routine ? [...routine.days].sort((a, b) => a.order - b.order) : []),
    [routine],
  );
  const day = days.find((d) => d.id === dayId) ?? null;
  const exercises = useMemo(
    () => (day ? [...day.exercises].sort((a, b) => a.order - b.order) : []),
    [day],
  );
  const progress = day ? dayProgress(day, checks, todayKey) : null;
  const detail = exercises.find((e) => e.id === detailId) ?? exercises[0] ?? null;
  const sessionCount = useMemo(
    () => (routines ? buildSessions(checks, routines).length : 0),
    [checks, routines],
  );

  /** Ejecuta una acción de a una por vez y revierte los checks locales si falla. */
  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (busy.current) return;
      busy.current = true;
      setSaving(true);
      setActionError(null);
      const snapshot = checks;
      try {
        await action();
      } catch (err) {
        setChecks(snapshot);
        setActionError(describeApiError(err, 'No se pudo guardar el cambio. Probá de nuevo.'));
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [checks],
  );

  function makeCheck(d: RoutineDay, exercise: RoutineExercise, id: string, clientId: string) {
    return {
      id,
      clientId,
      completedAt: new Date().toISOString(),
      routine: { id: routine!.id, name: routine!.name },
      day: { id: d.id, title: d.title },
      exercise: { id: exercise.id, name: exercise.exercise.name },
    } satisfies CheckItem;
  }

  const toggleExercise = (d: RoutineDay, exercise: RoutineExercise) =>
    run(async () => {
      const p = dayProgress(d, checks, todayKey);
      if (!isExerciseDone(p, exercise.id)) {
        const clientId = newClientId();
        const tmp = makeCheck(d, exercise, `tmp-${clientId}`, clientId);
        setChecks((cur) => [...cur, tmp]);
        try {
          const created = await api<CheckItem>('/me/routines/checks', {
            method: 'POST',
            json: { routineDayId: d.id, routineExerciseId: exercise.id, clientId },
          });
          setChecks((cur) => cur.map((c) => (c.id === tmp.id ? created : c)));
        } catch (err) {
          if (!isNetworkError(err)) throw err;
          // Sin conexión: el check queda tildado en pantalla y se sincroniza al reconectar.
          enqueueCheck({
            clientId,
            routineDayId: d.id,
            routineExerciseId: exercise.id,
            completedAt: tmp.completedAt,
          });
        }
        return;
      }

      // Destildar: se borran los checks de hoy de ese ejercicio.
      const own = p.doneByExercise.get(exercise.id) ?? [];
      const removing = new Set(own);
      let rest: RoutineExercise[] = [];
      if (own.length === 0 && p.dayChecks.length > 0) {
        // El día estaba tildado completo de una sola vez: se pasa a un check por ejercicio.
        p.dayChecks.forEach((id) => removing.add(id));
        rest = d.exercises.filter((e) => e.id !== exercise.id);
      }
      setChecks((cur) => cur.filter((c) => !removing.has(c.id)));
      await Promise.all(
        [...removing].map((id) => api(`/me/routines/checks/${id}`, { method: 'DELETE' })),
      );
      if (rest.length > 0) await createMany(d, rest);
    });

  async function createMany(d: RoutineDay, list: RoutineExercise[]) {
    const items = list.map((e) => ({ exercise: e, clientId: newClientId() }));
    const temps = items.map(({ exercise, clientId }) =>
      makeCheck(d, exercise, `tmp-${clientId}`, clientId),
    );
    setChecks((cur) => [...cur, ...temps]);
    const batch = items.map(({ exercise, clientId }) => ({
      clientId,
      routineDayId: d.id,
      routineExerciseId: exercise.id,
    }));
    try {
      const res = await api<{ items: CheckItem[] }>('/me/routines/checks/batch', {
        method: 'POST',
        json: { checks: batch },
      });
      const sent = new Set(batch.map((c) => c.clientId));
      setChecks((cur) => [
        ...cur.filter((c) => !c.clientId || !sent.has(c.clientId)),
        ...res.items,
      ]);
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      const completedAt = new Date().toISOString();
      batch.forEach((c) => enqueueCheck({ ...c, completedAt }));
    }
  }

  const toggleDay = (d: RoutineDay) =>
    run(async () => {
      const p = dayProgress(d, checks, todayKey);
      if (p.completed < p.total) {
        await createMany(
          d,
          d.exercises.filter((e) => !isExerciseDone(p, e.id)),
        );
        return;
      }
      const ids = new Set([...p.dayChecks, ...[...p.doneByExercise.values()].flat()]);
      setChecks((cur) => cur.filter((c) => !ids.has(c.id)));
      await Promise.all(
        [...ids].map((id) => api(`/me/routines/checks/${id}`, { method: 'DELETE' })),
      );
    });

  function showDetail(e: RoutineExercise) {
    setDetailId(e.id);
    if (!window.matchMedia(DESKTOP).matches) setSheetOpen(true);
  }

  async function downloadPdf() {
    if (!routine) return;
    setDownloading(true);
    setActionError(null);
    try {
      const { blob, filename } = await apiBlob(`/me/routines/${routine.id}/pdf`);
      saveBlob(blob, filename ?? `rutina-${routine.name}.pdf`);
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudo descargar el PDF.'));
    } finally {
      setDownloading(false);
    }
  }

  // ───────────── Estados ─────────────

  if (loadError) {
    return (
      <Page>
        <Alert variant="danger">{loadError}</Alert>
      </Page>
    );
  }
  if (!routines) {
    return (
      <Page>
        <p className="py-16 text-center text-sm text-text-muted">Cargando tus rutinas…</p>
      </Page>
    );
  }
  if (!routine || !day || !progress) {
    return (
      <Page>
        <Header title="Mis rutinas de entrenamiento" />
        <Card padding="lg" className="mt-6 text-center">
          <p className="font-display text-lg font-medium text-text">
            Todavía no tenés una rutina asignada
          </p>
          <p className="mt-1 text-sm text-text-muted">
            Cuando tu entrenador te asigne una, la vas a ver acá para marcarla en sala.
          </p>
        </Card>
      </Page>
    );
  }

  const pct = percent(progress.completed, progress.total);
  const dayDone = progress.total > 0 && progress.completed === progress.total;
  const cycle = `Vigente del ${formatShortDate(routine.startDate)}${
    routine.endDate ? ` al ${formatShortDate(routine.endDate)}` : ''
  }`;

  return (
    <Page>
      <Header
        title="Mis rutinas de entrenamiento"
        subtitle={`${routine.name} · ${cycle}`}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setHistoryOpen(true)}
              leftIcon={<History aria-hidden="true" className="size-4" />}
            >
              Historial ({sessionCount})
            </Button>
            <Button
              variant="outline"
              onClick={() => void downloadPdf()}
              loading={downloading}
              leftIcon={<Download aria-hidden="true" className="size-4" />}
            >
              Descargar PDF
            </Button>
          </>
        }
      />

      {routines.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Rutina">
          {routines.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRoutineId(r.id);
                setDayId(defaultDay(r, today)?.id ?? null);
                setDetailId(null);
              }}
              aria-pressed={r.id === routine.id}
              className={cn(
                'cursor-pointer rounded-[8px] border px-3 py-1.5 text-sm',
                r.id === routine.id
                  ? 'border-accent text-accent-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {r.name}
            </button>
          ))}
        </div>
      )}

      {actionError && (
        <Alert variant="danger" className="mt-4" role="alert">
          {actionError}
        </Alert>
      )}

      {/* Pestañas por día */}
      <div
        role="tablist"
        aria-label="Días de entrenamiento"
        className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
      >
        {days.map((d, i) => {
          const p = dayProgress(d, checks, todayKey);
          const active = d.id === day.id;
          return (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setDayId(d.id);
                setDetailId(null);
              }}
              className={cn(
                'shrink-0 cursor-pointer rounded-[10px] border px-3.5 py-2 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                active
                  ? 'border-accent bg-accent-soft/40 font-medium text-text'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              Día {i + 1} · {d.title}
              <span className="ml-1.5 font-mono text-xs text-accent-text">
                {p.completed}/{p.total}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid gap-5 pb-24 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
        <Card padding="lg" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.01em] text-text">
                {day.title}
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                Marcá cada ejercicio al terminar para guardarlo en tu historial.
              </p>
            </div>
            <div className="hidden lg:block">
              <Button
                variant={dayDone ? 'secondary' : 'primary'}
                onClick={() => void toggleDay(day)}
                disabled={saving || progress.total === 0}
              >
                {dayDone ? 'Desmarcar día' : 'Marcar día completo'}
              </Button>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
              <span data-testid="day-progress">
                {progress.completed} de {progress.total} ejercicios completados
              </span>
              <span className="font-mono text-accent-text uppercase">{pct}% completado</span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-border-strong"
              role="progressbar"
              aria-label="Progreso del día"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.completed}
            >
              <div
                className="h-full bg-accent transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Encabezado de columnas (solo escritorio) */}
          <div className="hidden grid-cols-[minmax(0,1fr)_56px_56px_72px_64px_84px] gap-2 border-b border-border pb-2 font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase lg:grid">
            <span>Ejercicio</span>
            <span>Ser.</span>
            <span>Reps</span>
            <span>Carga</span>
            <span>Pausa</span>
            <span>Guía</span>
          </div>

          <ul className="flex flex-col gap-3 lg:gap-0">
            {exercises.map((e, i) => {
              const done = isExerciseDone(progress, e.id);
              const selected = detail?.id === e.id;
              return (
                <li
                  key={e.id}
                  className={cn(
                    'flex items-center gap-3 rounded-[14px] border p-3 transition-colors lg:grid lg:grid-cols-[minmax(0,1fr)_56px_56px_72px_64px_84px] lg:gap-2 lg:rounded-none lg:border-0 lg:border-b lg:border-border lg:px-0 lg:py-3.5',
                    selected ? 'border-accent/50' : 'border-border',
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      aria-label={`${done ? 'Desmarcar' : 'Marcar'} ${exerciseName(e.exercise)}`}
                      onClick={() => void toggleExercise(day, e)}
                      disabled={saving}
                      className={cn(
                        'inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-[12px] border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait lg:size-5 lg:rounded-[5px] lg:border',
                        done
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border-strong hover:border-accent',
                      )}
                    >
                      {done && (
                        <Check aria-hidden="true" strokeWidth={3} className="size-6 lg:size-3.5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p className="text-[15px] leading-snug font-medium text-text lg:truncate lg:text-sm">
                        <span className="hidden font-mono text-text-muted lg:inline">
                          {String(i + 1).padStart(2, '0')}{' '}
                        </span>
                        {exerciseName(e.exercise)}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-text-muted lg:hidden">
                        {e.sets} series · {e.reps} reps
                        {e.weightKg ? ` · ${formatCarga(e.weightKg)}` : ''}
                        {e.restSec !== null ? ` · ${e.restSec}s pausa` : ''}
                      </p>
                      <p className="mt-0.5 hidden font-mono text-[11px] tracking-[0.04em] text-text-muted uppercase lg:block">
                        {e.exercise.targetMuscles[0]
                          ? muscleLabel(e.exercise.targetMuscles[0])
                          : e.exercise.bodyParts[0]
                            ? bodyPartLabel(e.exercise.bodyParts[0])
                            : ''}{' '}
                        · {done ? 'Completado' : 'Pendiente'}
                      </p>
                    </div>
                  </div>
                  <span className="hidden font-mono text-xs text-text-secondary lg:block">
                    {e.sets}
                  </span>
                  <span className="hidden font-mono text-xs text-text-secondary lg:block">
                    {e.reps}
                  </span>
                  <span className="hidden font-mono text-xs text-text-secondary lg:block">
                    {formatCarga(e.weightKg)}
                  </span>
                  <span className="hidden font-mono text-xs text-text-secondary lg:block">
                    {formatRest(e.restSec)}
                  </span>
                  <button
                    type="button"
                    onClick={() => showDetail(e)}
                    aria-label={`Ver ejercicio ${exerciseName(e.exercise)}`}
                    className={cn(
                      'shrink-0 cursor-pointer rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent lg:border-0 lg:px-0 lg:py-0 lg:text-left lg:font-normal lg:text-text-secondary lg:hover:text-accent-text',
                      selected
                        ? 'border-accent/60 bg-accent-soft/50 text-accent-text lg:bg-transparent'
                        : 'border-border bg-surface-muted text-text',
                    )}
                  >
                    <span className="lg:hidden">Ver ejercicio</span>
                    <span className="hidden lg:inline">
                      {selected ? 'Viendo' : 'Ver ejercicio'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* Panel de ejercicio (solo escritorio) */}
        <aside className="hidden lg:block" aria-label="Detalle del ejercicio">
          {detail && (
            <Card padding="lg" className="sticky top-6 flex flex-col gap-4">
              <div>
                <p className="font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase">
                  ExerciseDB #{detail.exercise.externalId}
                  {detail.exercise.equipments[0]
                    ? ` · ${equipmentLabel(detail.exercise.equipments[0])}`
                    : ''}
                </p>
                <h2 className="mt-1 font-display text-xl font-medium text-text">
                  {exerciseName(detail.exercise)}
                </h2>
              </div>
              <ExerciseDetail item={detail} />
            </Card>
          )}
        </aside>
      </div>

      {/* Marcar día completo (móvil): fija sobre la barra inferior */}
      <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-20 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6 pb-3 lg:hidden">
        <Button
          size="lg"
          fullWidth
          variant={dayDone ? 'secondary' : 'primary'}
          onClick={() => void toggleDay(day)}
          disabled={saving || progress.total === 0}
        >
          {dayDone ? 'Desmarcar día' : 'Marcar día completo ✓'}
        </Button>
      </div>

      {/* Bottom-sheet del GIF (móvil, Figma M03) */}
      <Drawer
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        placement="bottom"
        title={detail ? exerciseName(detail.exercise) : 'Ejercicio'}
        subtitle={detail ? `ExerciseDB #${detail.exercise.externalId}` : undefined}
        footer={
          detail && (
            <Button
              size="lg"
              fullWidth
              variant={isExerciseDone(progress, detail.id) ? 'secondary' : 'primary'}
              disabled={saving}
              onClick={() => void toggleExercise(day, detail)}
            >
              {isExerciseDone(progress, detail.id)
                ? 'Desmarcar ejercicio'
                : 'Marcar ejercicio completado ✓'}
            </Button>
          )
        }
      >
        {detail && <ExerciseDetail item={detail} />}
      </Drawer>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        routines={routines}
        cycleStart={routine.startDate < addDays(todayKey, 0) ? routine.startDate : todayKey}
        todayKey={todayKey}
      />
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      {children}
    </div>
  );
}

function Header({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 md:pr-40">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-text sm:text-4xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1.5 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
