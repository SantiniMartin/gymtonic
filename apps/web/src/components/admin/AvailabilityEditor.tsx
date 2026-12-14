'use client';

import { useState } from 'react';
import { Alert, Button, cn, Input } from '@/components/ui';
import { dayName, dayShort, WEEK_DAYS, type TimeSlot } from '@/lib/schedule';
import { addAvailability } from '@/lib/users';

interface Props {
  value: TimeSlot[];
  onChange: (slots: TimeSlot[]) => void;
}

/** Días y horas en que el entrenador está en la sala. Se guarda junto con el perfil. */
export function AvailabilityEditor({ value, onChange }: Props) {
  const [days, setDays] = useState<number[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggle = (day: number) =>
    setDays((list) => (list.includes(day) ? list.filter((d) => d !== day) : [...list, day]));

  function add() {
    const result = addAvailability(value, days, from, to);
    if ('error' in result) return setError(result.error);
    setError(null);
    setDays([]);
    setFrom('');
    setTo('');
    onChange(result.slots);
  }

  return (
    <div role="group" aria-label="Disponibilidad en sala" className="flex flex-col gap-2.5">
      <div>
        <p className="text-xs text-text">Disponibilidad en sala</p>
        <p className="text-xs text-text-muted">
          Los socios la usan para elegir entrenador. Se aplica al guardar el perfil.
        </p>
      </div>

      {value.length === 0 ? (
        <p className="text-xs text-text-muted">Sin horarios cargados.</p>
      ) : (
        <ul aria-label="Franjas cargadas" className="flex flex-wrap gap-2">
          {value.map((slot) => {
            const label = `${dayName(slot.dayOfWeek)} ${slot.startTime}–${slot.endTime}`;
            return (
              <li
                key={`${slot.dayOfWeek}-${slot.startTime}`}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface-muted py-1 pr-1 pl-2.5 font-mono text-[11px] text-text"
              >
                {dayShort(slot.dayOfWeek)} {slot.startTime}–{slot.endTime}
                <button
                  type="button"
                  aria-label={`Quitar ${label}`}
                  onClick={() => onChange(value.filter((s) => s !== slot))}
                  className="flex size-5 cursor-pointer items-center justify-center rounded-full text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap gap-1.5">
        {WEEK_DAYS.map((day) => (
          <button
            key={day.value}
            type="button"
            aria-pressed={days.includes(day.value)}
            aria-label={day.label}
            onClick={() => toggle(day.value)}
            className={cn(
              'cursor-pointer rounded-[8px] border px-2.5 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-accent',
              days.includes(day.value)
                ? 'border-accent bg-accent-soft text-accent-text'
                : 'border-border bg-field text-text-muted',
            )}
          >
            {day.short}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Desde"
          type="time"
          mono
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input label="Hasta" type="time" mono value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
      <Button type="button" variant="outline" size="sm" onClick={add}>
        + Agregar franja
      </Button>
    </div>
  );
}
