'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Drawer, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/front-desk';
import {
  dateField,
  formTimes,
  periodRange,
  shiftCorrection,
  shiftForm,
  type AdminPayroll,
  type ShiftForm,
} from '@/lib/payroll';
import { dayLabel, hoursText, periodName, span, timeOfDay, type Shift } from '@/lib/shifts';
import { userErrorMessage } from '@/lib/users';

interface Props {
  payroll: AdminPayroll;
  onClose: () => void;
  /** Se guardó un turno: hay que recalcular la nómina del período. */
  onSaved: (change: 'corrected' | 'added') => Promise<void>;
}

/** Formulario de un turno: sirve para corregir uno fichado y para agregar uno omitido. */
function ShiftEditor({
  label,
  heading,
  submitLabel,
  initial,
  open,
  dates,
  summary,
  canSubmit,
  onSubmit,
  onCancel,
}: {
  label: string;
  heading: string;
  submitLabel: string;
  initial: ShiftForm;
  /** El turno sigue abierto: la hora de egreso puede quedar vacía. */
  open?: boolean;
  dates?: { min: string; max: string };
  summary: (form: ShiftForm) => { minutes: number | null; overnight: boolean } | null;
  canSubmit: (form: ShiftForm) => boolean;
  onSubmit: (form: ShiftForm, note: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<ShiftForm>(initial);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const times = summary(form);
  const field = (key: keyof ShiftForm) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(form, note.trim());
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo guardar el turno.'));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label={label}
      className="flex flex-col gap-3 rounded-[14px] border border-accent p-4"
    >
      <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px]">
        <p className="text-accent-text">● {heading}</p>
        <p className="text-text-muted">
          {times?.minutes == null
            ? open
              ? 'El turno sigue abierto'
              : ''
            : `Duración: ${span(Math.max(0, times.minutes))}${times.overnight ? ' · termina al día siguiente' : ''}`}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="Fecha" type="date" mono required {...dates} {...field('date')} />
        <Input label="Hora de ingreso" type="time" mono required {...field('checkIn')} />
        <Input label="Hora de egreso" type="time" mono required={!open} {...field('checkOut')} />
      </div>
      <Input
        label="Nota de auditoría (obligatoria)"
        maxLength={300}
        required
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <Alert variant="danger">{error}</Alert>}
      <div className="flex gap-2">
        <Button
          type="submit"
          className="flex-1"
          loading={busy}
          disabled={!canSubmit(form) || !note.trim()}
        >
          {submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** Turnos fichados de un entrenador en el período de su nómina (Figma 28). */
export function ShiftsDrawer({ payroll, onClose, onSaved }: Props) {
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Id del turno que se corrige, o 'new' para el alta de uno omitido. */
  const [editing, setEditing] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [today] = useState(() => new Date());
  const { period, trainer } = payroll;
  const paid = payroll.status === 'PAID';

  useEffect(() => {
    let stale = false;
    const { from, to } = periodRange(period);
    api<Shift[]>(`/admin/shifts?trainerId=${trainer.id}&from=${from}&to=${to}`)
      .then((list) => {
        if (!stale) setShifts(list);
      })
      .catch((err: unknown) => {
        if (!stale) setError(userErrorMessage(err, 'No se pudieron cargar los turnos.'));
      });
    return () => {
      stale = true;
    };
  }, [period, trainer.id, version]);

  const range = periodRange(period);
  const todayField = dateField(today);
  const dates = { min: range.from, max: range.to < todayField ? range.to : todayField };

  async function saved(change: 'corrected' | 'added') {
    setEditing(null);
    setVersion((v) => v + 1);
    await onSaved(change);
  }

  async function correct(shift: Shift, form: ShiftForm, note: string) {
    const correction = shiftCorrection(shift, form);
    if (!correction) return;
    await api<Shift>(`/admin/shifts/${shift.id}`, {
      method: 'PUT',
      json: { ...correction.changes, note },
    });
    await saved('corrected');
  }

  async function add(form: ShiftForm, note: string) {
    const times = formTimes(form);
    if (!times?.checkOut) return;
    await api<Shift>('/admin/shifts', {
      method: 'POST',
      json: {
        trainerId: trainer.id,
        checkIn: times.checkIn.toISOString(),
        checkOut: times.checkOut.toISOString(),
        note,
      },
    });
    await saved('added');
  }

  return (
    <Drawer
      open
      onClose={onClose}
      size="xl"
      title={`Turnos fichados · ${trainer.firstName} ${trainer.lastName}`}
      subtitle={`${periodName(period)} · ${hoursText(payroll.hoursWorked)} liquidadas = ${money(payroll.hoursAmount)} · Cada ajuste queda en Auditoría.`}
    >
      {paid && (
        <Alert variant="info" className="mb-3">
          Esta nómina ya se pagó: sus turnos se muestran solo para consulta.
        </Alert>
      )}
      {error ? (
        <Alert variant="danger">{error}</Alert>
      ) : !shifts ? (
        <p className="py-8 text-center text-text-muted">Cargando turnos…</p>
      ) : shifts.length === 0 ? (
        <p className="py-8 text-center text-text-muted">No hay turnos fichados en este período.</p>
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label="Turnos del período">
          {shifts.map((shift) => (
            <li key={shift.id}>
              {editing === shift.id ? (
                <ShiftEditor
                  label="Corregir turno"
                  heading="EDITANDO TURNO"
                  submitLabel="Guardar corrección y recalcular"
                  initial={shiftForm(shift)}
                  open={shift.open}
                  summary={(form) => shiftCorrection(shift, form)}
                  canSubmit={(form) => {
                    const correction = shiftCorrection(shift, form);
                    return !!correction && Object.keys(correction.changes).length > 0;
                  }}
                  onSubmit={(form, note) => correct(shift, form, note)}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] border border-border bg-surface-inset px-4 py-3">
                  <span className="w-28 text-[13px] font-medium">
                    {dayLabel(shift.checkIn, today)}
                  </span>
                  <span className="font-mono text-xs">
                    {timeOfDay(shift.checkIn)} →{' '}
                    {shift.checkOut ? timeOfDay(shift.checkOut) : 'En curso'}
                  </span>
                  <span className="flex-1 font-mono text-xs text-accent-text">
                    {shift.open ? (
                      <Badge size="sm" variant="warning">
                        Turno abierto
                      </Badge>
                    ) : (
                      span(shift.durationMinutes ?? 0)
                    )}
                  </span>
                  {!paid && (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(shift.id)}>
                      Editar
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!paid && shifts && (
        <div className="mt-3">
          {editing === 'new' ? (
            <ShiftEditor
              label="Agregar turno omitido"
              heading="TURNO MANUAL"
              submitLabel="Agregar turno y recalcular"
              initial={{ date: '', checkIn: '', checkOut: '' }}
              dates={dates}
              summary={formTimes}
              canSubmit={(form) => !!formTimes(form)?.minutes}
              onSubmit={add}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <Button variant="outline" fullWidth onClick={() => setEditing('new')}>
              + Agregar turno manual omitido
            </Button>
          )}
        </div>
      )}
    </Drawer>
  );
}
