'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Drawer, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/front-desk';
import {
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
  /** Se guardó una corrección: hay que recalcular la nómina del período. */
  onCorrected: () => Promise<void>;
}

function EditShift({
  shift,
  onCancel,
  onSaved,
}: {
  shift: Shift;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<ShiftForm>(() => shiftForm(shift));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const correction = shiftCorrection(shift, form);
  const unchanged = !correction || Object.keys(correction.changes).length === 0;
  const field = (key: keyof ShiftForm) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!correction) return;
    setBusy(true);
    setError(null);
    try {
      await api<Shift>(`/admin/shifts/${shift.id}`, {
        method: 'PUT',
        json: { ...correction.changes, note: note.trim() },
      });
      await onSaved();
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo guardar la corrección.'));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      aria-label="Corregir turno"
      className="flex flex-col gap-3 rounded-[14px] border border-accent p-4"
    >
      <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px]">
        <p className="text-accent-text">● EDITANDO TURNO</p>
        <p className="text-text-muted">
          {correction?.minutes == null
            ? 'El turno sigue abierto'
            : `Duración: ${span(Math.max(0, correction.minutes))}${correction.overnight ? ' · termina al día siguiente' : ''}`}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="Fecha" type="date" mono required {...field('date')} />
        <Input label="Hora de ingreso" type="time" mono required {...field('checkIn')} />
        <Input
          label="Hora de egreso"
          type="time"
          mono
          required={!shift.open}
          {...field('checkOut')}
        />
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
          disabled={unchanged || !note.trim()}
        >
          Guardar corrección y recalcular
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** Turnos fichados de un entrenador en el período de su nómina (Figma 28). */
export function ShiftsDrawer({ payroll, onClose, onCorrected }: Props) {
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  async function saved() {
    setEditing(null);
    setVersion((v) => v + 1);
    await onCorrected();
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
                <EditShift shift={shift} onCancel={() => setEditing(null)} onSaved={saved} />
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
    </Drawer>
  );
}
