'use client';

import { useEffect, useState } from 'react';
import {
  fetchShifts,
  onShiftChanged,
  secondsSince,
  timeOfDay,
  useNow,
  type Shift,
} from '@/lib/shifts';

/** Indicador permanente de turno abierto en el menú del entrenador (Figma 12). */
export function SidebarShift() {
  const [state, setState] = useState<{ open: Shift | null; at: number }>({ open: null, at: 0 });
  const now = useNow(30_000, state.at);
  const open = state.open;

  useEffect(() => {
    let stale = false;
    const load = () => {
      fetchShifts()
        .then((shifts) => {
          if (!stale) setState({ open: shifts.find((s) => s.open) ?? null, at: Date.now() });
        })
        // Es un recordatorio: si falla, el menú queda sin el bloque.
        .catch(() => {});
    };
    load();
    const unsubscribe = onShiftChanged(load);
    return () => {
      stale = true;
      unsubscribe();
    };
  }, []);

  if (!open) return null;
  const minutes = Math.floor(secondsSince(open.checkIn, now) / 60);

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <p className="tracking-[0.06em] text-accent-text">● TURNO ABIERTO</p>
      <p className="font-mono text-text">Ingreso {timeOfDay(open.checkIn)} hs</p>
      <p className="text-text-muted">
        {Math.floor(minutes / 60)} h {minutes % 60} min en sala
      </p>
    </div>
  );
}
