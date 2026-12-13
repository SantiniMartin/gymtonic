'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarClock, CircleAlert } from 'lucide-react';
import { QrPassCard } from '@/components/member/QrPassCard';
import { Badge, Card, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  formatDecimal,
  formatLongDate,
  formatMoney,
  formatShortDate,
  greeting,
  localDateKey,
  pickNextSession,
  pickTodayWorkout,
  summarizeMembership,
  summarizeWeight,
  type HistoryCheck,
  type Invoice,
  type ProgressEntry,
  type Routine,
  type WeeklySlot,
} from '@/lib/home';
import { exerciseName } from '@/lib/exercise-i18n';
import { fetchChecks } from '@/lib/routines';
import { dayName } from '@/lib/schedule';

interface HomeData {
  invoices: Invoice[] | null;
  progress: ProgressEntry[] | null;
  routines: Routine[] | null;
  checksToday: HistoryCheck[] | null;
  schedules: WeeklySlot[] | null;
}

const EMPTY: HomeData = {
  invoices: null,
  progress: null,
  routines: null,
  checksToday: null,
  schedules: null,
};

/** Inicio del socio (Figma 05 y M01). Cada tarjeta carga y falla por separado. */
export default function MemberHomePage() {
  const { user } = useAuth();
  const [data, setData] = useState<HomeData>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    const today = localDateKey(new Date());
    void Promise.allSettled([
      api<Invoice[]>('/me/invoices'),
      api<ProgressEntry[]>('/me/progress'),
      api<Routine[]>('/me/routines'),
      fetchChecks(today, today),
      api<WeeklySlot[]>('/me/schedules'),
    ]).then(([invoices, progress, routines, checksToday, schedules]) => {
      if (cancelled) return;
      const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null);
      setData({
        invoices: ok(invoices),
        progress: ok(progress),
        routines: ok(routines),
        checksToday: ok(checksToday),
        schedules: ok(schedules),
      });
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const membership = useMemo(
    () => (data.invoices ? summarizeMembership(data.invoices, now) : null),
    [data.invoices, now],
  );
  const weight = useMemo(
    () => (data.progress ? summarizeWeight(data.progress) : null),
    [data.progress],
  );
  const workout = useMemo(() => {
    if (!data.routines) return null;
    return pickTodayWorkout(data.routines, data.checksToday ?? [], now);
  }, [data.routines, data.checksToday, now]);
  const nextSession = useMemo(
    () => (data.schedules ? pickNextSession(data.schedules, now) : null),
    [data.schedules, now],
  );

  const firstName = user?.firstName ?? '';

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <header className="mb-6 flex flex-col gap-1 lg:mb-8">
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-text sm:text-4xl">
          {greeting(now)}
          {firstName ? `, ${firstName}` : ''}. A darlo todo.
        </h1>
        <p className="text-sm text-text-muted">{formatLongDate(now)}</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-6">
        <QrPassCard accessBlocked={membership?.state === 'overdue'} />

        <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
          <div className="grid gap-5 sm:grid-cols-2 lg:gap-6">
            <MembershipCard summary={membership} loaded={loaded} failed={data.invoices === null} />
            <WeightCard summary={weight} loaded={loaded} failed={data.progress === null} />
          </div>
          <WorkoutCard
            workout={workout}
            loaded={loaded}
            failed={data.routines === null}
            hasRoutines={(data.routines?.length ?? 0) > 0}
          />
        </div>
      </div>

      <NextSessionBar session={nextSession} loaded={loaded} failed={data.schedules === null} />
    </div>
  );
}

// ───────────────────────────── Tarjetas ─────────────────────────────

function CardSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-[8px] bg-surface-muted', className)}
    />
  );
}

function CardError({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-text-muted">
      <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </p>
  );
}

function Label({ children }: { children: string }) {
  return <p className="text-sm text-text-muted">{children}</p>;
}

const MEMBERSHIP_BADGE = {
  ok: { variant: 'success', text: 'Al día' },
  'due-soon': { variant: 'warning', text: 'Próxima a vencer' },
  overdue: { variant: 'danger', text: 'Con deuda' },
  none: { variant: 'neutral', text: 'Sin cuotas' },
} as const;

function MembershipCard({
  summary,
  loaded,
  failed,
}: {
  summary: ReturnType<typeof summarizeMembership> | null;
  loaded: boolean;
  failed: boolean;
}) {
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <Label>Estado de membresía</Label>
      {!loaded ? (
        <CardSkeleton className="h-16" />
      ) : failed || !summary ? (
        <CardError>No se pudo cargar tu cuota.</CardError>
      ) : (
        <>
          <p className="font-mono text-4xl font-medium tracking-tight text-text">
            {summary.invoice ? formatMoney(summary.invoice.amount) : '—'}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
            <Badge
              variant={MEMBERSHIP_BADGE[summary.state].variant}
              size="sm"
              dot
              data-testid="membership-badge"
            >
              {MEMBERSHIP_BADGE[summary.state].text}
            </Badge>
            {summary.state === 'overdue' && summary.overdueCount > 1 && (
              <span>{summary.overdueCount} cuotas vencidas</span>
            )}
            {summary.nextDueDate && (
              <span className="font-mono">Vence: {formatShortDate(summary.nextDueDate)}</span>
            )}
          </div>
        </>
      )}
      <Link
        href="/member/invoices"
        className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium text-accent-text hover:underline"
      >
        Mis cuotas y pagos <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </Card>
  );
}

function WeightCard({
  summary,
  loaded,
  failed,
}: {
  summary: ReturnType<typeof summarizeWeight>;
  loaded: boolean;
  failed: boolean;
}) {
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <Label>Mi último peso</Label>
      {!loaded ? (
        <CardSkeleton className="h-16" />
      ) : failed ? (
        <CardError>No se pudo cargar tu progreso.</CardError>
      ) : summary ? (
        <>
          <p className="font-mono text-4xl font-medium tracking-tight text-text">
            {formatDecimal(summary.weightKg)} kg
          </p>
          <p className="font-mono text-xs text-text-muted">
            {summary.deltaKg !== null && (
              <>
                {summary.deltaKg > 0 ? '+' : ''}
                {formatDecimal(summary.deltaKg)} kg vs. registro anterior
              </>
            )}
            {summary.deltaKg !== null && summary.bmi !== null && ' · '}
            {summary.bmi !== null && <>IMC {formatDecimal(summary.bmi)}</>}
            {summary.deltaKg === null && summary.bmi === null && formatShortDate(summary.date)}
          </p>
        </>
      ) : (
        <p className="text-sm text-text-muted">Todavía no registraste tu peso.</p>
      )}
      <Link
        href="/member/progress"
        className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium text-accent-text hover:underline"
      >
        Mi progreso <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </Card>
  );
}

function WorkoutCard({
  workout,
  loaded,
  failed,
  hasRoutines,
}: {
  workout: ReturnType<typeof pickTodayWorkout>;
  loaded: boolean;
  failed: boolean;
  hasRoutines: boolean;
}) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      {!loaded ? (
        <CardSkeleton className="h-40" />
      ) : failed ? (
        <CardError>No se pudo cargar tu rutina.</CardError>
      ) : !workout ? (
        <div className="flex flex-col gap-1">
          <p className="font-mono text-xs tracking-[0.08em] text-text-muted uppercase">Hoy</p>
          <p className="font-display text-xl font-medium text-text">
            {hasRoutines ? 'Hoy es día de descanso' : 'Todavía no tenés una rutina asignada'}
          </p>
          <p className="text-sm text-text-muted">
            {hasRoutines
              ? 'Recuperá fuerzas: tu próximo entrenamiento está en Mis rutinas.'
              : 'Tu entrenador la va a cargar y la vas a ver acá.'}
          </p>
          {hasRoutines && (
            <Link
              href="/member/routines"
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-accent-text hover:underline"
            >
              Ver mis rutinas <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-xs tracking-[0.08em] text-text-muted uppercase">
              Hoy · {workout.routineName}
            </p>
            <Link
              href="/member/routines"
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-accent px-3 text-xs font-medium text-accent-fg shadow-xs transition-colors hover:bg-accent-hover"
            >
              Abrir rutina completa <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <div>
            <h2 className="font-display text-2xl font-medium tracking-[-0.01em] text-text">
              {workout.day.title}
            </h2>
            <p className="mt-1 text-sm text-text-muted" data-testid="workout-progress">
              {workout.completed} de {workout.total} ejercicios completados
            </p>
          </div>
          <div
            className="h-0.5 w-full overflow-hidden rounded-full bg-border-strong"
            role="progressbar"
            aria-label="Progreso del entrenamiento de hoy"
            aria-valuemin={0}
            aria-valuemax={workout.total}
            aria-valuenow={workout.completed}
          >
            <div
              className="h-full bg-accent"
              style={{
                width: `${workout.total ? (workout.completed / workout.total) * 100 : 0}%`,
              }}
            />
          </div>
          <ul className="divide-y divide-border">
            {workout.day.exercises.map((ex) => {
              const done = workout.completedIds.has(ex.id);
              return (
                <li
                  key={ex.id}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text">
                      {exerciseName(ex.exercise)}
                    </p>
                    <p
                      className={cn(
                        'font-mono text-[11px] tracking-[0.06em] uppercase',
                        done ? 'text-accent-text' : 'text-text-muted',
                      )}
                    >
                      {done ? 'Completado' : 'Pendiente'}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-xs text-text-secondary">
                    {ex.sets}×{ex.reps}
                    {ex.weightKg !== null && ` · ${formatDecimal(ex.weightKg, 0)} kg`}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}

function NextSessionBar({
  session,
  loaded,
  failed,
}: {
  session: ReturnType<typeof pickNextSession>;
  loaded: boolean;
  failed: boolean;
}) {
  let text: string;
  if (!loaded) text = 'Cargando…';
  else if (failed) text = 'No se pudo cargar tu horario.';
  else if (!session) text = 'Todavía no declaraste tus horarios de entrenamiento.';
  else {
    const { slot, inDays } = session;
    const when = inDays === 0 ? 'Hoy' : inDays === 1 ? 'Mañana' : dayName(slot.dayOfWeek);
    text = `${when} · ${slot.startTime}–${slot.endTime} hs`;
  }

  return (
    <Card
      padding="md"
      className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:mt-6"
    >
      <div className="flex items-center gap-3">
        <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-text-muted" />
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-text-muted uppercase">
            Tu próxima sesión
          </p>
          <p className="text-sm text-text" data-testid="next-session">
            {text}
          </p>
        </div>
      </div>
      <Link
        href="/member/schedules"
        className="inline-flex h-10 items-center justify-center rounded-[8px] border border-border-strong px-4 text-sm font-medium text-text transition-colors hover:bg-surface-muted"
      >
        Ver mi agenda
      </Link>
    </Card>
  );
}
