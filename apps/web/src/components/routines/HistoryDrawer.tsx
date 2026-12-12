'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { describeApiError } from '@/lib/api';
import { exerciseName } from '@/lib/exercise-i18n';
import {
  adherence,
  buildSessions,
  daysBetween,
  fetchChecks,
  formatPrescription,
  formatSessionDate,
  formatTime,
  type CheckItem,
  type Routine,
  type Session,
} from '@/lib/routines';
import { Alert, Button, cn, Drawer, Input } from '@/components/ui';

const PAGE = 4;

interface Loaded {
  key: string;
  checks: CheckItem[] | null;
  error: string | null;
}

export interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  routines: Routine[];
  /** Inicio del ciclo de la rutina activa (YYYY-MM-DD): rango por defecto. */
  cycleStart: string;
  todayKey: string;
}

/** Figma 21 · Historial de entrenamientos: rango de fechas, adherencia y sesiones. */
export function HistoryDrawer({
  open,
  onClose,
  routines,
  cycleStart,
  todayKey,
}: HistoryDrawerProps) {
  const [from, setFrom] = useState(cycleStart);
  const [to, setTo] = useState(todayKey);
  const [shown, setShown] = useState(PAGE);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const rangeValid = from !== '' && to !== '' && from <= to;
  const key = `${from}|${to}`;

  useEffect(() => {
    if (!open || !rangeValid) return;
    let cancelled = false;
    fetchChecks(from, to)
      .then((checks) => !cancelled && setLoaded({ key, checks, error: null }))
      .catch(
        (err: unknown) =>
          !cancelled &&
          setLoaded({
            key,
            checks: null,
            error: describeApiError(err, 'No se pudo cargar el historial.'),
          }),
      );
    return () => {
      cancelled = true;
    };
  }, [open, rangeValid, from, to, key]);

  const loading = rangeValid && loaded?.key !== key;
  const checks = loaded?.key === key ? loaded.checks : null;
  const sessions = useMemo(
    () => (checks ? buildSessions(checks, routines) : []),
    [checks, routines],
  );
  const stats = useMemo(() => adherence(sessions), [sessions]);
  const visible = sessions.slice(0, shown);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Historial de entrenamientos"
      subtitle="Revisá tus sesiones registradas, la adherencia al plan y la hora exacta de cada ejercicio tildado."
      size="xl"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Input
              label="Desde"
              type="date"
              value={from}
              max={to || todayKey}
              onChange={(e) => {
                setFrom(e.target.value);
                setShown(PAGE);
              }}
            />
          </div>
          <div className="w-44">
            <Input
              label="Hasta"
              type="date"
              value={to}
              min={from}
              max={todayKey}
              onChange={(e) => {
                setTo(e.target.value);
                setShown(PAGE);
              }}
            />
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setFrom(cycleStart);
              setTo(todayKey);
              setShown(PAGE);
            }}
          >
            Ciclo actual · {daysBetween(cycleStart, todayKey)} días
          </Button>
        </div>

        {!rangeValid && (
          <Alert variant="warning">La fecha “Desde” no puede ser posterior a “Hasta”.</Alert>
        )}
        {loaded?.key === key && loaded.error && <Alert variant="danger">{loaded.error}</Alert>}

        {loading ? (
          <p className="py-10 text-center text-sm text-text-muted">Cargando historial…</p>
        ) : (
          checks && (
            <>
              <Summary stats={stats} />
              {sessions.length === 0 ? (
                <p className="rounded-[14px] border border-border p-8 text-center text-sm text-text-muted">
                  No hay entrenamientos registrados en este período.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {visible.map((s) => (
                    <SessionCard
                      key={`${s.date}|${s.dayId}`}
                      session={s}
                      routines={routines}
                      todayKey={todayKey}
                    />
                  ))}
                </ul>
              )}
              {sessions.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted">
                  <span>
                    Mostrando {visible.length} de {sessions.length} sesiones entre {fmt(from)} y{' '}
                    {fmt(to)}
                  </span>
                  {visible.length < sessions.length && (
                    <button
                      type="button"
                      onClick={() => setShown((n) => n + PAGE)}
                      className="cursor-pointer font-mono text-accent-text hover:underline"
                    >
                      Ver {Math.min(PAGE, sessions.length - visible.length)} sesiones más ↓
                    </button>
                  )}
                </div>
              )}
            </>
          )
        )}
      </div>
    </Drawer>
  );
}

const fmt = (key: string) => key.split('-').reverse().join('/');

function Summary({ stats }: { stats: ReturnType<typeof adherence> }) {
  return (
    <section className="rounded-[14px] border border-accent/40 bg-surface-inset p-4">
      <p className="font-display text-lg font-medium text-text">
        {stats.sessions} {stats.sessions === 1 ? 'sesión registrada' : 'sesiones registradas'}
        {stats.percent !== null && ` · ${stats.percent}% ejercicios completados`}
      </p>
      {stats.percent !== null && (
        <>
          <div
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-border-strong"
            role="progressbar"
            aria-label="Adherencia al plan"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stats.percent}
          >
            <div className="h-full bg-accent" style={{ width: `${stats.percent}%` }} />
          </div>
          <p className="mt-2 font-mono text-xs text-text-muted">
            {stats.done} de {stats.planned} ejercicios tildados en el período
          </p>
        </>
      )}
    </section>
  );
}

function SessionCard({
  session: s,
  routines,
  todayKey,
}: {
  session: Session;
  routines: Routine[];
  todayKey: string;
}) {
  const day = routines.flatMap((r) => r.days).find((d) => d.id === s.dayId);
  const isToday = s.date === todayKey;
  const total = s.total ?? s.completedIds.size;
  const done = Math.min(s.completedIds.size, total);
  const complete = total > 0 && done >= total;
  const checkAt = (exerciseId: string): CheckItem | undefined =>
    s.checks
      .filter((c) => c.exercise?.id === exerciseId)
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt))[0];

  return (
    <li
      className={cn(
        'rounded-[14px] border bg-surface-inset p-4',
        isToday ? 'border-accent/50' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text">
            {formatSessionDate(s.date, todayKey)} · {s.routineName} — {s.dayTitle}
          </p>
          <p className="mt-0.5 font-mono text-xs text-text-muted">
            {formatTime(s.firstAt)} – {formatTime(s.lastAt)} hs
          </p>
        </div>
        <span
          className={cn(
            'rounded-[6px] px-2 py-1 font-mono text-xs',
            complete ? 'bg-accent-soft text-accent-text' : 'bg-surface-muted text-text-secondary',
          )}
        >
          {done}/{total} completados
        </span>
      </div>

      {day && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {[...day.exercises]
            .sort((a, b) => a.order - b.order)
            .map((e, i) => {
              const at = checkAt(e.id);
              const isDone = s.completedIds.has(e.id);
              return (
                <li
                  key={e.id}
                  className="flex items-center justify-between gap-3 rounded-[8px] bg-surface px-3 py-2 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border',
                        isDone ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong',
                      )}
                    >
                      {isDone && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="truncate text-text">
                      {String(i + 1).padStart(2, '0')} {exerciseName(e.exercise)}
                    </span>
                  </span>
                  <span className="hidden shrink-0 font-mono text-xs text-text-muted sm:inline">
                    {formatPrescription(e)}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-[6px] px-2 py-0.5 font-mono text-[11px]',
                      isDone
                        ? 'bg-accent-soft text-accent-text'
                        : 'bg-surface-muted text-text-muted',
                    )}
                  >
                    {isDone
                      ? at
                        ? `✓ Check ${formatTime(at.completedAt)} hs`
                        : '✓ Completado'
                      : 'Pendiente'}
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </li>
  );
}
