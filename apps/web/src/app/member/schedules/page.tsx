'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ScheduleSlotModal,
  type SlotCompatibilityNote,
} from '@/components/schedule/ScheduleSlotModal';
import { Alert, Button, Card, cn, Modal } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import {
  fetchMemberPlan,
  notifyPlanChanged,
  weekLabel,
  type MemberPlan,
  type Slot,
  type Trainer,
} from '@/lib/member-trainer';
import type { Routine } from '@/lib/routines';
import {
  computeCompatibility,
  dayName,
  formatDuration,
  slotDuration,
  sortSlots,
  summarizeAvailability,
  type TimeSlot,
} from '@/lib/schedule';

/** Lunes a sábado siempre; el domingo solo si tiene alguna franja. */
const WEEK = [1, 2, 3, 4, 5, 6];

const link = 'cursor-pointer hover:text-text focus-visible:outline-2 focus-visible:outline-accent';

interface Data extends MemberPlan {
  trainers: Trainer[];
  /** Título del día de rutina que toca cada día de la semana. */
  focus: Map<number, string>;
}

async function load(): Promise<Data> {
  const [plan, trainers, routines] = await Promise.all([
    fetchMemberPlan(),
    api<{ items: Trainer[] }>('/trainers?pageSize=100'),
    // El enfoque de cada día es un extra: sin rutinas la agenda funciona igual.
    api<Routine[]>('/me/routines').catch(() => []),
  ]);
  const focus = new Map<number, string>();
  for (const day of routines.flatMap((r) => r.days)) {
    if (day.dayOfWeek !== null && !focus.has(day.dayOfWeek)) focus.set(day.dayOfWeek, day.title);
  }
  return { ...plan, trainers: trainers.items, focus };
}

/** Mis horarios semanales y entrenador (Figma 08 y 29). */
export default function MemberSchedulesPage() {
  const [today] = useState(() => new Date());
  const [data, setData] = useState<Data | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; id?: string }>({ open: false });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Slot | null>(null);
  const [choosing, setChoosing] = useState<Trainer | null>(null);

  // Estables: Modal restaura el scroll de la página según cuándo cambia `onClose`.
  const closeForm = useCallback(() => setForm({ open: false }), []);
  const closeRemove = useCallback(() => setRemoving(null), []);
  const closeChoose = useCallback(() => setChoosing(null), []);

  useEffect(() => {
    let stale = false;
    load()
      .then((next) => {
        if (!stale) setData(next);
      })
      .catch((err: unknown) => {
        if (!stale) setLoadError(describeApiError(err, 'No se pudieron cargar tus horarios.'));
      });
    return () => {
      stale = true;
    };
  }, [version]);

  function changed(message: string) {
    setNotice(message);
    setActionError(null);
    setVersion((v) => v + 1);
    notifyPlanChanged();
  }

  const slots = sortSlots(data?.schedules ?? []);
  const editingIndex = form.id ? slots.findIndex((s) => s.id === form.id) : -1;
  const minutes = slots.reduce((sum, s) => sum + slotDuration(s), 0);
  const current = data?.trainer ?? null;

  function openForm(id?: string) {
    setSaveError(null);
    setNotice(null);
    setForm({ open: true, id });
  }

  async function save(slot: TimeSlot) {
    setSaving(true);
    setSaveError(null);
    const { dayOfWeek, startTime, endTime } = slot;
    try {
      await api(form.id ? `/me/schedules/${form.id}` : '/me/schedules', {
        method: form.id ? 'PUT' : 'POST',
        json: { dayOfWeek, startTime, endTime },
      });
      setForm({ open: false });
      changed(form.id ? 'Horario actualizado.' : 'Horario agregado.');
    } catch (err) {
      setSaveError(describeApiError(err, 'No se pudo guardar el horario.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(slot: Slot) {
    setRemoving(null);
    try {
      await api(`/me/schedules/${slot.id}`, { method: 'DELETE' });
      changed('Horario eliminado.');
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudo eliminar el horario.'));
    }
  }

  async function choose(trainer: Trainer) {
    setChoosing(null);
    try {
      await api('/me/trainer', { method: 'PUT', json: { trainerId: trainer.id } });
      changed(`Ahora entrenás con Prof. ${trainer.fullName}.`);
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudo cambiar de entrenador.'));
    }
  }

  const note = (slot: TimeSlot): SlotCompatibilityNote | null => {
    if (!current) return null;
    const ok = computeCompatibility([slot], current.availability).percent === 100;
    const ranges = current.availability
      .filter((a) => a.dayOfWeek === slot.dayOfWeek)
      .map((a) => `${a.startTime}–${a.endTime}`)
      .join(' y ');
    const name = `Prof. ${current.fullName}`;
    if (ok) return { ok, text: `Compatible con ${name} (en sala ${ranges} hs)` };
    return {
      ok,
      text: ranges
        ? `${name} está en sala ${ranges} hs ese día`
        : `${name} no atiende los ${dayName(slot.dayOfWeek).toLowerCase()}`,
    };
  };

  const ranked = (data?.trainers ?? [])
    .map((trainer) => ({ trainer, compat: computeCompatibility(slots, trainer.availability) }))
    .sort(
      (a, b) =>
        Number(b.trainer.id === current?.id) - Number(a.trainer.id === current?.id) ||
        b.compat.percent - a.compat.percent ||
        a.trainer.fullName.localeCompare(b.trainer.fullName, 'es'),
    );
  const days = slots.some((s) => s.dayOfWeek === 0) ? [...WEEK, 0] : WEEK;

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Mis horarios y entrenador
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Organizá tu semana y entrená con el acompañamiento indicado.
          </p>
        </div>
        <Button onClick={() => openForm()} disabled={!data}>
          + Agregar horario
        </Button>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      {loadError ? (
        <Alert variant="danger">{loadError}</Alert>
      ) : !data ? (
        <p className="py-16 text-center text-sm text-text-muted">Cargando tu semana…</p>
      ) : (
        <>
          <Card padding="lg" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-medium text-text">
                  Tu semana en Gym Tonic
                </h2>
                <p className="mt-1 font-mono text-[13px] text-text-muted">
                  {slots.length} {slots.length === 1 ? 'franja activa' : 'franjas activas'} ·{' '}
                  {minutes === 0 ? '0 min' : formatDuration(minutes)} de entrenamiento semanal
                </p>
              </div>
              <p className="text-xs tracking-[0.06em] text-text-muted uppercase">
                Semana del {weekLabel(today)}
              </p>
            </div>

            <ul
              aria-label="Agenda semanal"
              className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
            >
              {days.map((day) => {
                const own = slots.filter((s) => s.dayOfWeek === day);
                return (
                  <li
                    key={day}
                    className="flex flex-col gap-3 rounded-[8px] border border-border bg-bg-deep px-3 py-4"
                  >
                    <p className="text-xs tracking-[0.06em] text-text-muted uppercase">
                      {dayName(day)}
                    </p>
                    {own.length === 0 ? (
                      <>
                        <p className="font-display text-2xl text-text-muted">—</p>
                        <p className="text-xs text-text-muted">Descanso</p>
                      </>
                    ) : (
                      own.map((slot) => (
                        <div key={slot.id} className="flex flex-col gap-1.5">
                          <p className="font-mono text-lg tracking-[-0.02em] text-text">
                            {slot.startTime} – {slot.endTime}
                          </p>
                          <p className="flex gap-2 text-xs text-text-muted">
                            <button
                              type="button"
                              className={link}
                              onClick={() => openForm(slot.id)}
                              aria-label={`Editar franja del ${dayName(day)} ${slot.startTime}`}
                            >
                              Editar
                            </button>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              className={link}
                              onClick={() => setRemoving(slot)}
                              aria-label={`Quitar franja del ${dayName(day)} ${slot.startTime}`}
                            >
                              Quitar
                            </button>
                          </p>
                        </div>
                      ))
                    )}
                    {own.length > 0 && data.focus.has(day) && (
                      <p className="text-[13px] text-text">{data.focus.get(day)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card padding="lg" className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-2xl font-medium text-text">
                Acompañamiento que se adapta a vos
              </h2>
              <p className="mt-1 text-[13px] text-text-muted">
                Podés cambiar de entrenador cuando quieras. Tu historial de entrenamientos se
                conserva.
              </p>
            </div>
            {ranked.length === 0 ? (
              <Alert variant="warning">
                Por ahora no hay entrenadores disponibles. Consultá en recepción.
              </Alert>
            ) : (
              <ul aria-label="Entrenadores" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {ranked.map(({ trainer, compat }) => {
                  const mine = trainer.id === current?.id;
                  const hours = summarizeAvailability(trainer.availability);
                  return (
                    <li
                      key={trainer.id}
                      className={cn(
                        'flex flex-col items-start gap-3.5 rounded-[10px] border bg-bg-deep px-4 py-5',
                        mine ? 'border-accent/50' : 'border-border',
                      )}
                    >
                      <p
                        className={cn(
                          'text-xs tracking-[0.06em]',
                          mine ? 'text-accent-text' : 'text-text-muted',
                        )}
                      >
                        {mine ? '✓ TU ENTRENADOR ACTUAL' : 'DISPONIBLE'}
                      </p>
                      <h3 className="font-display text-2xl leading-tight font-medium text-text">
                        Prof. {trainer.fullName}
                      </h3>
                      {trainer.specialty && (
                        <p className="text-[13px] text-text-muted">{trainer.specialty}</p>
                      )}
                      {slots.length > 0 && (
                        <p className="font-mono text-xs text-text">{compat.percent}% compatible</p>
                      )}
                      <p className="font-mono text-xs text-text-muted">
                        Horario en sala
                        <br />
                        {hours || 'Sin horarios cargados'}
                      </p>
                      {mine ? (
                        slots.length > 0 && (
                          <p className="text-xs text-text-muted">
                            {compat.uncovered.length === 0
                              ? 'Coincide con tus horarios declarados.'
                              : 'No cubre todas tus franjas.'}
                          </p>
                        )
                      ) : (
                        <Button
                          variant="outline"
                          className="mt-auto"
                          onClick={() => setChoosing(trainer)}
                          aria-label={`Elegir a Prof. ${trainer.fullName}`}
                        >
                          Elegir este entrenador
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      )}

      <ScheduleSlotModal
        open={form.open}
        onClose={closeForm}
        existing={slots}
        editingIndex={editingIndex >= 0 ? editingIndex : undefined}
        onSave={(slot) => void save(slot)}
        getNote={note}
        saving={saving}
        serverError={saveError}
      />

      <Modal
        open={removing !== null}
        onClose={closeRemove}
        title="Quitar horario"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeRemove}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => removing && void remove(removing)}>
              Quitar
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">
          Se quita la franja del {removing && dayName(removing.dayOfWeek).toLowerCase()} de{' '}
          {removing?.startTime} a {removing?.endTime}.
        </p>
      </Modal>

      <Modal
        open={choosing !== null}
        onClose={closeChoose}
        title="Cambiar de entrenador"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeChoose}>
              Cancelar
            </Button>
            <Button onClick={() => choosing && void choose(choosing)}>Cambiar entrenador</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-text-secondary">Vas a entrenar con Prof. {choosing?.fullName}.</p>
          {current && (
            <Alert variant="warning">
              Las rutinas activas que armó Prof. {current.fullName} quedan inactivas hasta que tu
              nuevo entrenador te asigne una. Tu historial se conserva.
            </Alert>
          )}
        </div>
      </Modal>
    </section>
  );
}
