/** Panel del entrenador: tipos de sus alumnos y reglas de presentación. */
import { api } from './api';
import { formatDecimal, localDateKey, parseDateKey } from './home';
import { dayShort } from './schedule';

export interface Slot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface StudentListItem {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  activeRoutine: { id: string; name: string } | null;
  feeStatus: 'UP_TO_DATE' | 'IN_DEBT';
  schedules: Slot[];
}

export interface ProgressControl {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  notes: string | null;
}

export interface DayCompliance {
  dayId: string;
  lastDate: string;
  completedExercises: number;
  wholeDay: boolean;
}

export interface StudentDetail {
  id: string;
  fullName: string;
  email: string;
  birthDate: string | null;
  membershipStartDate: string;
  feeStatus: 'UP_TO_DATE' | 'IN_DEBT';
  overdueInvoices: number;
  activeRoutine: { id: string; name: string } | null;
  schedules: Slot[];
  progress: ProgressControl[];
  adherence: { sessions30d: number; lastCheckAt: string | null; days: DayCompliance[] };
}

const STUDENTS_PAGE_SIZE = 100;

/** Todos los alumnos del entrenador: los filtros y la búsqueda se resuelven en pantalla. */
export async function fetchStudents(): Promise<StudentListItem[]> {
  const students: StudentListItem[] = [];
  for (let page = 1; ; page++) {
    const res = await api<{ items: StudentListItem[]; total: number }>(
      `/trainer/students?page=${page}&pageSize=${STUDENTS_PAGE_SIZE}`,
    );
    students.push(...res.items);
    if (students.length >= res.total || res.items.length === 0) return students;
  }
}

export type StudentFilter = 'ALL' | 'TODAY' | 'NO_ROUTINE';

export function filterStudents(
  students: StudentListItem[],
  filter: StudentFilter,
  search: string,
  weekday: number,
): StudentListItem[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return students.filter((s) => {
    if (filter === 'TODAY' && !s.schedules.some((x) => x.dayOfWeek === weekday)) return false;
    if (filter === 'NO_ROUTINE' && s.activeRoutine) return false;
    const text = `${s.fullName} ${s.email}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Semana de lunes a domingo, con los días sin repetir. */
const weekOrder = (day: number) => (day + 6) % 7;
const scheduleDays = (slots: Slot[]): string[] =>
  [...new Set(slots.map((s) => s.dayOfWeek))]
    .sort((a, b) => weekOrder(a) - weekOrder(b))
    .map(dayShort);

/** "Lun / Mié / Vie · 18:00" */
export function scheduleSummary(slots: Slot[]): string {
  if (slots.length === 0) return 'Sin horarios declarados';
  const starts = [...new Set(slots.map((s) => s.startTime))].sort();
  return `${scheduleDays(slots).join(' / ')} · ${starts.join(' y ')}`;
}

export const scheduleDayList = (slots: Slot[]): string => scheduleDays(slots).join(' · ') || '—';

export const scheduleRanges = (slots: Slot[]): string =>
  [...new Set(slots.map((s) => `${s.startTime} a ${s.endTime} hs`))].sort().join(' · ');

export function ageOn(birthDate: string, today: Date): number {
  const birth = parseDateKey(birthDate);
  const before =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  return today.getFullYear() - birth.getFullYear() - (before ? 1 : 0);
}

/** "julio 2026" */
export const monthYear = (key: string): string =>
  parseDateKey(key)
    .toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
    .replace(' de ', ' ');

/** Último peso y altura conocidos, y cuánto cambió el peso desde el primer control. */
export function bodySummary(progress: ProgressControl[]) {
  const weights = progress.flatMap((p) => (p.weightKg === null ? [] : [p.weightKg]));
  const heights = progress.flatMap((p) => (p.heightCm === null ? [] : [p.heightCm]));
  const weight = weights.at(-1) ?? null;
  const height = heights.at(-1) ?? null;
  const change = weights.length > 1 ? weights.at(-1)! - weights[0]! : null;

  return {
    text:
      [
        weight === null ? null : `${formatDecimal(weight)} kg`,
        height === null ? null : `${height} cm`,
      ]
        .filter(Boolean)
        .join(' · ') || 'Sin controles',
    change:
      change === null
        ? null
        : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatDecimal(Math.abs(change))} kg acumulados`,
  };
}

/** "Hoy · 3/5 en curso" · "Vie 04/12 · 6/6" */
export function complianceLabel(
  compliance: DayCompliance | undefined,
  total: number,
  today: string,
): string {
  if (!compliance) return 'Sin registros';
  const done = compliance.wholeDay ? total : Math.min(compliance.completedExercises, total);
  const isToday = compliance.lastDate === today;
  const date = parseDateKey(compliance.lastDate);
  const when = isToday
    ? 'Hoy'
    : `${dayShort(date.getDay())} ${compliance.lastDate.slice(8)}/${compliance.lastDate.slice(5, 7)}`;
  return `${when} · ${done}/${total}${isToday && done < total ? ' en curso' : ''}`;
}

/** "hoy 18:24" o "04/12 18:24", en hora local. */
export function lastCheckLabel(iso: string | null, now: Date): string {
  if (!iso) return 'Sin checks todavía';
  const date = new Date(iso);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const key = localDateKey(date);
  const day = key === localDateKey(now) ? 'hoy' : `${key.slice(8)}/${key.slice(5, 7)}`;
  return `${day} ${time}`;
}
