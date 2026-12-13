'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, cn, Modal, Select } from '@/components/ui';
import {
  formatDuration,
  slotDuration,
  timeOptions,
  validateSlot,
  WEEK_DAYS,
  type TimeSlot,
} from '@/lib/schedule';

export interface SlotCompatibilityNote {
  ok: boolean;
  text: string;
}

export interface ScheduleSlotModalProps {
  open: boolean;
  onClose: () => void;
  /** Franjas ya cargadas, para detectar superposiciones. */
  existing: TimeSlot[];
  /** Si se está editando, el índice de la franja dentro de `existing`. */
  editingIndex?: number;
  onSave: (slot: TimeSlot) => void;
  /** Mensaje en vivo bajo el rango horario (por ejemplo, la compatibilidad con el entrenador). */
  getNote?: (slot: TimeSlot) => SlotCompatibilityNote | null;
  /** Texto de la etiqueta superior; cambia según desde dónde se abre. */
  eyebrow?: string;
  /** Mientras se guarda en el servidor, bloquea el botón. */
  saving?: boolean;
  /** Error devuelto por el servidor al guardar. */
  serverError?: string | null;
}

const DEFAULT_SLOT: TimeSlot = { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' };

function SlotForm({
  onClose,
  existing,
  editingIndex,
  onSave,
  getNote,
  saving,
  serverError,
}: Omit<ScheduleSlotModalProps, 'open' | 'eyebrow'>) {
  const initial = editingIndex !== undefined ? existing[editingIndex] : undefined;
  // Para una franja nueva se propone el primer día libre, así no abre marcando una superposición.
  const [slot, setSlot] = useState<TimeSlot>(
    () =>
      initial ?? {
        ...DEFAULT_SLOT,
        dayOfWeek:
          WEEK_DAYS.find((d) => !existing.some((s) => s.dayOfWeek === d.value))?.value ??
          DEFAULT_SLOT.dayOfWeek,
      },
  );

  const hourOptions = useMemo(() => {
    const base = timeOptions();
    // Una franja guardada con una hora fuera de la grilla (por ejemplo 18:15) no debe desaparecer.
    for (const t of [slot.startTime, slot.endTime]) if (t && !base.includes(t)) base.push(t);
    return base.sort().map((t) => ({ value: t, label: `${t} hs` }));
  }, [slot.startTime, slot.endTime]);

  const error = validateSlot(slot, existing, editingIndex);
  const note = !error ? (getNote?.(slot) ?? null) : null;
  const duration = slotDuration(slot);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!error) onSave(slot);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Select
          label="Día de la semana (Lunes a Sábado)"
          value={String(slot.dayOfWeek)}
          onChange={(e) => setSlot({ ...slot, dayOfWeek: Number(e.target.value) })}
          options={WEEK_DAYS.map((d) => ({ value: String(d.value), label: d.label }))}
        />
        <div role="group" aria-label="Días rápidos" className="grid grid-cols-6 gap-2">
          {WEEK_DAYS.map((d) => {
            const active = slot.dayOfWeek === d.value;
            return (
              <button
                key={d.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSlot({ ...slot, dayOfWeek: d.value })}
                className={cn(
                  'h-8 cursor-pointer rounded-[7px] font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  active
                    ? 'bg-accent font-bold text-accent-fg'
                    : 'bg-surface-muted text-text-muted hover:text-text',
                )}
              >
                {d.short}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Select
          label="Hora de inicio"
          mono
          value={slot.startTime}
          onChange={(e) => setSlot({ ...slot, startTime: e.target.value })}
          options={hourOptions}
        />
        <Select
          label="Hora de fin"
          mono
          value={slot.endTime}
          onChange={(e) => setSlot({ ...slot, endTime: e.target.value })}
          options={hourOptions}
        />
      </div>

      {error ? (
        <Alert variant="danger">{error}</Alert>
      ) : note ? (
        <Alert variant={note.ok ? 'success' : 'warning'}>
          {note.text} · {formatDuration(duration)}
        </Alert>
      ) : null}
      {serverError && <Alert variant="danger">{serverError}</Alert>}

      <div className="mt-1 flex gap-3">
        <Button type="button" variant="secondary" size="lg" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" size="lg" className="flex-1" loading={saving}>
          Guardar horario
        </Button>
      </div>
    </form>
  );
}

/**
 * Agregar o editar una franja horaria (Figma 29). Valida el rango y las superposiciones
 * antes de guardar. Se reutiliza en el onboarding y en "Mis horarios".
 */
export function ScheduleSlotModal({
  open,
  onClose,
  eyebrow = 'AGENDA DEL SOCIO',
  ...formProps
}: ScheduleSlotModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <span className="flex flex-col gap-1">
          <span className="font-mono text-[10px] font-medium text-accent-text">{eyebrow}</span>
          <span>Agregar / Editar franja horaria</span>
        </span>
      }
      subtitle="Definí qué día y en qué rango asistís para coordinar con tu entrenador."
    >
      <SlotForm onClose={onClose} {...formProps} />
    </Modal>
  );
}
