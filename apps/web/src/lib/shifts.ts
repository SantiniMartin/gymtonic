/** Fichaje y salario del entrenador: tipos, formatos y aviso de cambios al menú lateral. */
import { useEffect, useState } from 'react';
import { api } from './api';
import { formatDecimal, localDateKey } from './home';

export interface Shift {
  id: string;
  checkIn: string;
  checkOut: string | null;
  durationMinutes: number | null;
  open: boolean;
}

export interface Salary {
  period: string;
  hoursWorked: number;
  hourlyRate: number;
  hoursAmount: number;
  studentsCount: number;
  perStudentRate: number;
  studentsAmount: number;
  total: number;
}

export interface Payroll {
  id: string;
  period: string;
  hoursWorked: number;
  studentsCount: number;
  hoursAmount: number;
  studentsAmount: number;
  total: number;
  status: 'PENDING' | 'PAID';
  paidAt: string | null;
}

export const fetchShifts = () => api<Shift[]>('/trainer/shifts');

const CHANGED = 'gt:shift-changed';
export const notifyShiftChanged = () => window.dispatchEvent(new Event(CHANGED));
export function onShiftChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

/**
 * La hora actual, actualizada cada `everyMs`. `since` es cuándo se leyeron los datos: entre
 * dos actualizaciones la hora nunca queda por detrás de eso.
 */
export function useNow(everyMs: number, since = 0): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return Math.max(now, since);
}

export const secondsSince = (iso: string, now: number): number =>
  Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));

const two = (n: number) => String(n).padStart(2, '0');

/** 11662 → "03:14:22" */
export const clock = (seconds: number): string =>
  `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;

/** 255 → "4h 15m" */
export const span = (minutes: number): string =>
  `${Math.floor(minutes / 60)}h ${two(minutes % 60)}m`;

export const hoursText = (hours: number): string => `${formatDecimal(hours)} h`;

export const timeOfDay = (iso: string): string => {
  const d = new Date(iso);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** "Hoy 07/12" · "Sáb 05/12" */
export function dayLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const short = `${two(date.getDate())}/${two(date.getMonth() + 1)}`;
  if (localDateKey(date) === localDateKey(now)) return `Hoy ${short}`;
  const name = date.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${short}`;
}

/** Turnos cerrados que empezaron en el mes actual. */
export function monthStats(shifts: Shift[], now: Date) {
  const month = localDateKey(now).slice(0, 7);
  const closed = shifts.filter(
    (s) => !s.open && localDateKey(new Date(s.checkIn)).startsWith(month),
  );
  const minutes = closed.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
  return {
    hours: minutes / 60,
    closed: closed.length,
    averageHours: closed.length ? minutes / 60 / closed.length : null,
  };
}

/** "2026-12" → "Diciembre 2026" */
export function periodName(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const name = new Date(year!, month! - 1, 1).toLocaleDateString('es-AR', { month: 'long' });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

/** Los últimos `count` períodos, del actual hacia atrás. El API cuenta los meses en UTC. */
export function recentPeriods(now: Date, count = 12): string[] {
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7),
  );
}

/** "31/12": último día del período. */
export function periodEnd(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return `${two(new Date(year!, month!, 0).getDate())}/${two(month!)}`;
}
