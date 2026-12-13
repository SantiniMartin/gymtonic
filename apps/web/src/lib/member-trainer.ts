/** Entrenador y horarios del socio: tipos y aviso de cambios entre la página y el menú lateral. */
import { api } from './api';
import { dayShort, sortSlots, type TimeSlot } from './schedule';

export interface Trainer {
  id: string;
  fullName: string;
  specialty: string | null;
  bio: string | null;
  availability: TimeSlot[];
}

export interface Slot extends TimeSlot {
  id: string;
}

export interface MemberPlan {
  trainer: Trainer | null;
  schedules: Slot[];
}

export const fetchMemberPlan = () => api<MemberPlan>('/me/onboarding');

const CHANGED = 'gt:member-plan-changed';

/** El menú lateral vuelve a pedir el entrenador y los horarios. */
export const notifyPlanChanged = () => window.dispatchEvent(new Event(CHANGED));

export function onPlanChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

/** "Lun · Mié · Vie · 18:00 hs" */
export function planSummary(slots: TimeSlot[]): string {
  if (slots.length === 0) return 'Sin horarios cargados';
  const sorted = sortSlots(slots);
  const days = [...new Set(sorted.map((s) => dayShort(s.dayOfWeek)))];
  const starts = [...new Set(sorted.map((s) => s.startTime))];
  // La hora solo si es la misma todos los días.
  return [...days, ...(starts.length === 1 ? [`${starts[0]} hs`] : [])].join(' · ');
}

/** Lunes de la semana de `today`, como "7 de diciembre". */
export function weekLabel(today: Date): string {
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return monday.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
}
