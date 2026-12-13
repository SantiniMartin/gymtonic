'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LogOut, Plus } from 'lucide-react';
import { api, describeApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  computeCompatibility,
  dayName,
  dayShort,
  sortSlots,
  summarizeAvailability,
  type TimeSlot,
} from '@/lib/schedule';
import { RequireRole } from '@/components/auth/RequireRole';
import {
  ScheduleSlotModal,
  type SlotCompatibilityNote,
} from '@/components/schedule/ScheduleSlotModal';
import { Alert, Button, cn, DumbbellLoader, Input } from '@/components/ui';

const ROLES = ['MEMBER'] as const;

interface Trainer {
  id: string;
  fullName: string;
  specialty: string | null;
  bio: string | null;
  availability: TimeSlot[];
}

interface TrainersPage {
  items: Trainer[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Días únicos de un conjunto de franjas, como "Lun, Mié y Vie". */
function listDays(slots: TimeSlot[]): string {
  const days = [...new Set(sortSlots(slots).map((s) => dayShort(s.dayOfWeek)))];
  if (days.length <= 1) return days.join('');
  return `${days.slice(0, -1).join(', ')} y ${days[days.length - 1]}`;
}

function OnboardingFlow() {
  const { user, refreshUser, logout } = useAuth();
  const router = useRouter();
  const done = user?.onboardingCompleted === true;

  const [birthDate, setBirthDate] = useState('');
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [trainers, setTrainers] = useState<Trainer[] | null>(null);
  const [trainersError, setTrainersError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<{ open: boolean; index?: number }>({ open: false });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Un socio que ya completó el alta no tiene nada que hacer acá.
  useEffect(() => {
    if (done) router.replace('/member');
  }, [done, router]);

  useEffect(() => {
    if (done) return;
    let active = true;
    api<TrainersPage>('/trainers?pageSize=100')
      .then((page) => {
        if (active) setTrainers(page.items);
      })
      .catch((err: unknown) => {
        if (active) setTrainersError(describeApiError(err, 'No pudimos cargar los entrenadores.'));
      });
    return () => {
      active = false;
    };
  }, [done, attempt]);

  const sortedSlots = useMemo(() => sortSlots(slots), [slots]);

  /**
   * La API solo filtra por los horarios ya guardados, y el socio nuevo todavía no tiene ninguno:
   * por eso la compatibilidad se calcula acá con la misma regla de cobertura.
   */
  const ranked = useMemo(() => {
    const list = (trainers ?? []).map((trainer) => ({
      trainer,
      compat: computeCompatibility(slots, trainer.availability),
    }));
    return list.sort(
      (a, b) =>
        b.compat.percent - a.compat.percent ||
        a.trainer.fullName.localeCompare(b.trainer.fullName, 'es'),
    );
  }, [trainers, slots]);

  const hasSlots = slots.length > 0;
  const chosenId =
    selectedId && ranked.some((r) => r.trainer.id === selectedId)
      ? selectedId
      : hasSlots
        ? (ranked[0]?.trainer.id ?? null)
        : null;
  const chosenTrainer = ranked.find((r) => r.trainer.id === chosenId)?.trainer;

  const birthDateInvalid = birthDate !== '' && birthDate > todayIso();
  const missing = !hasSlots
    ? 'Cargá al menos una franja horaria para continuar.'
    : !chosenId
      ? 'Elegí tu entrenador para continuar.'
      : birthDateInvalid
        ? 'La fecha de nacimiento no puede ser futura.'
        : null;

  const getNote = (slot: TimeSlot): SlotCompatibilityNote | null => {
    // Sin entrenador elegido todavía, el aviso usa uno que cubra esta franja (o el primero).
    const noteTrainer =
      chosenTrainer ??
      ranked.find((r) => computeCompatibility([slot], r.trainer.availability).percent === 100)
        ?.trainer ??
      ranked[0]?.trainer;
    if (!noteTrainer) return null;
    const dayRanges = noteTrainer.availability
      .filter((a) => a.dayOfWeek === slot.dayOfWeek)
      .map((a) => `${a.startTime}–${a.endTime}`);
    const name = `Prof. ${noteTrainer.fullName}`;
    const covered = computeCompatibility([slot], noteTrainer.availability).percent === 100;
    if (covered) {
      return { ok: true, text: `Compatible con ${name} (en sala ${dayRanges.join(' y ')} hs)` };
    }
    return {
      ok: false,
      text: dayRanges.length
        ? `${name} está en sala ${dayRanges.join(' y ')} hs ese día`
        : `${name} no atiende los ${dayName(slot.dayOfWeek).toLowerCase()}`,
    };
  };

  const saveSlot = (slot: TimeSlot) => {
    setSlots((prev) => {
      // `modal.index` es el índice dentro de la lista ordenada que ve el socio.
      if (modal.index === undefined) return [...prev, slot];
      const target = sortedSlots[modal.index];
      return prev.map((s) => (s === target ? slot : s));
    });
    setModal({ open: false });
  };

  const removeSlot = (index: number) => {
    const target = sortedSlots[index];
    setSlots((prev) => prev.filter((s) => s !== target));
  };

  const finish = async () => {
    if (missing || !chosenId) return;
    setSubmitting(true);
    setError(null);
    try {
      if (birthDate) {
        await api('/me/profile', { method: 'PATCH', json: { birthDate } });
      }
      await api('/me/onboarding', {
        method: 'POST',
        json: {
          trainerId: chosenId,
          schedules: sortedSlots.map(({ dayOfWeek, startTime, endTime }) => ({
            dayOfWeek,
            startTime,
            endTime,
          })),
        },
      });
      await refreshUser();
      router.replace('/member');
    } catch (err) {
      setError(describeApiError(err, 'No pudimos completar tu alta. Probá de nuevo.'));
      setSubmitting(false);
    }
  };

  if (!user || done) return <DumbbellLoader fullScreen label="Cargando…" />;

  const step1Done = hasSlots;

  return (
    <div className="min-h-dvh bg-bg px-4 py-8 sm:px-8 lg:px-14 lg:py-10">
      <div className="mx-auto flex max-w-[1488px] flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border pb-6">
          <span className="font-display text-2xl leading-[1.15] font-bold tracking-[-0.03em] text-text">
            GYM TONIC
          </span>
          <ol className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] leading-[1.45]">
            <li className={step1Done ? 'text-accent-text' : 'text-text'}>
              01 Tus horarios{step1Done ? ' ✓' : ''}
            </li>
            <li aria-hidden="true" className="text-text-muted">
              →
            </li>
            <li className={step1Done ? 'text-text' : 'text-text-muted'}>02 Elegir entrenador</li>
          </ol>
        </header>

        <div className="flex flex-col gap-3">
          <h1 className="font-display text-[32px] leading-[1.15] font-medium tracking-[-0.02em] text-text sm:text-[40px]">
            ¡Bienvenido a GYM TONIC, {user.firstName}!
          </h1>
          <p className="text-base leading-[1.45] text-text-muted">
            Completá estos 2 pasos en menos de 1 minuto para activar tu QR y asignar tu profesor.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Paso 1 · Disponibilidad */}
          <section
            aria-labelledby="paso-1"
            className="flex flex-col gap-6 rounded-[16px] border border-border bg-surface p-6 shadow-[0_8px_24px_rgba(0,0,0,0.18)] sm:p-8"
          >
            <div className="flex flex-col gap-2.5">
              <p className="text-xs leading-[1.45] tracking-[0.06em] text-text-muted">
                PASO 01 · TU DISPONIBILIDAD
              </p>
              <h2
                id="paso-1"
                className="font-display text-2xl leading-[1.15] font-medium tracking-[-0.02em] text-text"
              >
                ¿Cuándo pensás entrenar?
              </h2>
              <p className="text-sm leading-[1.45] text-text-muted">
                Podés modificar tus días y horarios cuando quieras.
              </p>
            </div>

            <Input
              type="date"
              mono
              fieldSize="lg"
              label="Fecha de nacimiento (opcional)"
              max={todayIso()}
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              error={birthDateInvalid ? 'La fecha de nacimiento no puede ser futura.' : undefined}
              hint="Nos ayuda a calcular tu progreso físico."
            />

            {hasSlots ? (
              <ul className="flex flex-col gap-2">
                {sortedSlots.map((slot, index) => (
                  <li
                    key={`${slot.dayOfWeek}-${slot.startTime}-${slot.endTime}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[8px] border border-border bg-bg p-4"
                  >
                    <span className="w-[115px] text-[15px] text-text">
                      {dayName(slot.dayOfWeek)}
                    </span>
                    <span className="min-w-0 flex-1 font-mono text-sm text-text">
                      {slot.startTime} – {slot.endTime} hs
                    </span>
                    <span className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => setModal({ open: true, index })}
                        aria-label={`Editar franja del ${dayName(slot.dayOfWeek)}`}
                        className="cursor-pointer text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSlot(index)}
                        aria-label={`Quitar franja del ${dayName(slot.dayOfWeek)}`}
                        className="cursor-pointer text-text-muted hover:text-danger-text focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Quitar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-[8px] border border-dashed border-border px-4 py-5 text-sm text-text-muted">
                Todavía no cargaste ninguna franja. Agregá los días y horarios en los que pensás
                venir.
              </p>
            )}

            <Button
              variant="outline"
              leftIcon={<Plus className="size-4" />}
              onClick={() => setModal({ open: true })}
              fullWidth
            >
              Agregar {hasSlots ? 'otra ' : 'una '}franja horaria
            </Button>

            <div className="mt-auto flex flex-col gap-2 pt-2 text-text-muted">
              <p className="font-mono text-xs">
                {plural(
                  new Set(slots.map((s) => s.dayOfWeek)).size,
                  'DÍA SELECCIONADO',
                  'DÍAS SELECCIONADOS',
                )}
              </p>
              <p className="text-sm">La constancia transforma el esfuerzo en progreso.</p>
            </div>
          </section>

          {/* Paso 2 · Entrenador personal */}
          <section
            aria-labelledby="paso-2"
            className="flex flex-col gap-6 rounded-[16px] border border-border bg-surface p-6 shadow-[0_8px_24px_rgba(0,0,0,0.18)] sm:p-8"
          >
            <div className="flex flex-col gap-2.5">
              <p className="text-xs leading-[1.45] tracking-[0.06em] text-text-muted">
                PASO 02 · RECOMENDADO PARA VOS
              </p>
              <h2
                id="paso-2"
                className="font-display text-2xl leading-[1.15] font-medium tracking-[-0.02em] text-text"
              >
                Elegí tu entrenador personal
              </h2>
              <p className="text-sm leading-[1.45] text-text-muted">
                Calculamos automáticamente quién está en sala en tus franjas.
              </p>
            </div>

            {trainers === null && !trainersError && (
              <p role="status" className="text-sm text-text-muted">
                Cargando entrenadores…
              </p>
            )}
            {trainersError && (
              <Alert variant="danger">
                {trainersError}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setTrainersError(null);
                    setAttempt((n) => n + 1);
                  }}
                  className="cursor-pointer underline"
                >
                  Reintentar
                </button>
              </Alert>
            )}
            {trainers?.length === 0 && (
              <Alert variant="warning">
                Por ahora no hay entrenadores disponibles. Consultá en recepción.
              </Alert>
            )}

            <div
              role="radiogroup"
              aria-label="Entrenadores disponibles"
              className="flex flex-col gap-4"
            >
              {ranked.map(({ trainer, compat }) => {
                const selected = trainer.id === chosenId;
                return (
                  <button
                    key={trainer.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setSelectedId(trainer.id)}
                    className={cn(
                      'flex cursor-pointer flex-col gap-3 rounded-[12px] border p-6 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      selected
                        ? 'border-accent/45 bg-surface-alt'
                        : 'border-border bg-surface-inset hover:border-border-strong',
                    )}
                  >
                    <span className="flex items-start gap-4 text-xs leading-[1.45]">
                      <span
                        className={cn(
                          'min-w-0 flex-1 tracking-[0.06em]',
                          selected ? 'text-accent-text' : 'text-text-muted',
                        )}
                      >
                        {selected ? 'SELECCIONADA' : 'DISPONIBLE'}
                      </span>
                      {hasSlots && (
                        <span
                          className={cn(
                            'font-mono whitespace-nowrap',
                            selected ? 'text-text' : 'text-text-muted',
                          )}
                        >
                          {compat.percent}% compatible
                        </span>
                      )}
                    </span>
                    <span className="flex flex-col gap-1.5">
                      <span className="font-display text-2xl leading-[1.15] font-medium tracking-[-0.02em] text-text">
                        Prof. {trainer.fullName}
                      </span>
                      {trainer.specialty && (
                        <span className="text-sm leading-[1.45] text-text-muted">
                          {trainer.specialty}
                        </span>
                      )}
                    </span>
                    <span className="text-[13px] leading-[1.45] text-text-muted">
                      {!hasSlots
                        ? `En sala: ${summarizeAvailability(trainer.availability) || 'sin horarios cargados'}.`
                        : compat.uncovered.length === 0
                          ? `✓ Coincide en ${plural(new Set(slots.map((s) => s.dayOfWeek)).size, 'día seleccionado', 'días seleccionados')} (${listDays(slots)}). En sala: ${summarizeAvailability(trainer.availability)}.`
                          : `${compat.covered.length ? `Coincide ${listDays(compat.covered)}. ` : ''}No cubre ${listDays(compat.uncovered)}. En sala: ${summarizeAvailability(trainer.availability)}.`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-auto flex flex-col gap-4 pt-2">
              {error && <Alert variant="danger">{error}</Alert>}
              {missing && !error && (
                <p className="text-center text-xs text-text-muted">{missing}</p>
              )}
              <Button
                size="lg"
                fullWidth
                loading={submitting}
                disabled={Boolean(missing)}
                onClick={() => void finish()}
              >
                <span className="flex items-center gap-2">
                  Finalizar alta y activar mi Pase QR
                  <ArrowRight aria-hidden="true" className="size-4" />
                </span>
              </Button>
              <p className="text-center text-xs text-text-muted">
                Tu pase se activará al completar estos pasos.
              </p>
            </div>
          </section>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <LogOut aria-hidden="true" className="size-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>

      <ScheduleSlotModal
        open={modal.open}
        onClose={() => setModal({ open: false })}
        existing={sortedSlots}
        editingIndex={modal.index}
        onSave={saveSlot}
        getNote={getNote}
        eyebrow="AGENDA DEL SOCIO · ONBOARDING"
      />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <RequireRole roles={ROLES}>
      <OnboardingFlow />
    </RequireRole>
  );
}
