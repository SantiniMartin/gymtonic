/**
 * Rutinas del socio, checks diarios e historial. Funciones puras (sin red ni DOM) salvo
 * `fetchChecks`, que arma la consulta.
 */
import { api } from './api';
import { localDateKey, parseDateKey } from './home';

export interface ExerciseInfo {
  externalId: string;
  name: string;
  gifUrl: string | null;
  targetMuscles: string[];
  bodyParts: string[];
  equipments: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

export interface RoutineExercise {
  id: string;
  order: number;
  sets: number;
  reps: string;
  restSec: number | null;
  weightKg: number | null;
  notes: string | null;
  exercise: ExerciseInfo;
}

export interface RoutineDay {
  id: string;
  order: number;
  /** 0 = domingo … 6 = sábado; `null` si no está atado a un día fijo. */
  dayOfWeek: number | null;
  title: string;
  exercises: RoutineExercise[];
}

export interface Routine {
  id: string;
  name: string;
  description: string | null;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string | null;
  days: RoutineDay[];
}

/** Un ejercicio (o el día completo, si `exercise` es null) marcado como hecho. */
export interface CheckItem {
  id: string;
  clientId: string | null;
  completedAt: string;
  routine: { id: string; name: string };
  day: { id: string; title: string };
  exercise: { id: string; name: string } | null;
}

interface HistoryResponse {
  date: string;
  routines: { routineId: string; routineName: string; checks: CheckItem[] }[];
}

const DAY_MS = 86_400_000;

export function addDays(key: string, days: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return localDateKey(d);
}

/** Fecha local (YYYY-MM-DD) en la que se registró un check. */
export const checkLocalDate = (check: Pick<CheckItem, 'completedAt'>): string =>
  localDateKey(new Date(check.completedAt));

/**
 * Trae los checks entre dos fechas locales. La API filtra por día UTC, así que se pide un día de
 * margen a cada lado y se recorta acá según el reloj del socio (un check de las 22:00 en
 * Argentina ya es "mañana" en UTC).
 */
export async function fetchChecks(fromLocal: string, toLocal: string): Promise<CheckItem[]> {
  const groups = await api<HistoryResponse[]>(
    `/me/history?from=${addDays(fromLocal, -1)}&to=${addDays(toLocal, 1)}`,
  );
  return groups
    .flatMap((g) => g.routines.flatMap((r) => r.checks))
    .filter((c) => {
      const d = checkLocalDate(c);
      return d >= fromLocal && d <= toLocal;
    });
}

/** Día de la rutina que se abre por defecto: el de hoy; si no hay, el primero. */
export function defaultDay(routine: Routine, today: Date): RoutineDay | null {
  const days = [...routine.days].sort((a, b) => a.order - b.order);
  return days.find((d) => d.dayOfWeek === today.getDay()) ?? days[0] ?? null;
}

/** Checks de `dayId` en una fecha local concreta. */
export function checksOfDay(checks: CheckItem[], dayId: string, dateKey: string): CheckItem[] {
  return checks.filter((c) => c.day.id === dayId && checkLocalDate(c) === dateKey);
}

export interface DayProgress {
  total: number;
  completed: number;
  /** ejercicio → ids de los checks de hoy que lo marcan. */
  doneByExercise: Map<string, string[]>;
  /** Checks de "día completo" (sin ejercicio) de hoy. */
  dayChecks: string[];
}

/** Progreso de un día en una fecha. Un check de día completo cuenta todos los ejercicios. */
export function dayProgress(day: RoutineDay, checks: CheckItem[], dateKey: string): DayProgress {
  const todays = checksOfDay(checks, day.id, dateKey);
  const dayChecks = todays.filter((c) => c.exercise === null).map((c) => c.id);
  const doneByExercise = new Map<string, string[]>();
  for (const c of todays) {
    if (!c.exercise) continue;
    doneByExercise.set(c.exercise.id, [...(doneByExercise.get(c.exercise.id) ?? []), c.id]);
  }
  const allDone = dayChecks.length > 0;
  const completed = allDone
    ? day.exercises.length
    : day.exercises.filter((e) => doneByExercise.has(e.id)).length;
  return { total: day.exercises.length, completed, doneByExercise, dayChecks };
}

export const isExerciseDone = (p: DayProgress, exerciseId: string): boolean =>
  p.dayChecks.length > 0 || p.doneByExercise.has(exerciseId);

export const percent = (completed: number, total: number): number =>
  total === 0 ? 0 : Math.round((completed / total) * 100);

// ───────────────────────────── Formato ─────────────────────────────

/** "4 × 8 · 85 kg" */
export function formatPrescription(e: Pick<RoutineExercise, 'sets' | 'reps' | 'weightKg'>): string {
  const base = `${e.sets} × ${e.reps}`;
  return e.weightKg !== null && e.weightKg > 0 ? `${base} · ${trimNumber(e.weightKg)} kg` : base;
}

export const formatRest = (restSec: number | null): string =>
  restSec === null ? '—' : `${restSec} s`;

const trimNumber = (n: number): string => String(Number(n.toFixed(2)));

export const formatCarga = (weightKg: number | null): string =>
  weightKg !== null && weightKg > 0 ? `${trimNumber(weightKg)} kg` : '—';

const capitalize = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
export const label = (s: string): string => capitalize(s.trim());

/** "18:41" en hora local. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "Hoy, Lunes 07/12/2026" / "Viernes 04/12/2026" */
export function formatSessionDate(key: string, todayKey: string): string {
  const d = parseDateKey(key);
  const names = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const text = `${names[d.getDay()]} ${dd}/${mm}/${d.getFullYear()}`;
  return key === todayKey ? `Hoy, ${text}` : text;
}

// ───────────────────────────── Historial ─────────────────────────────

export interface Session {
  /** Fecha local YYYY-MM-DD. */
  date: string;
  routineName: string;
  dayId: string;
  dayTitle: string;
  /** Ejercicios distintos marcados (o todos, si hubo check de día completo). */
  completedIds: Set<string>;
  /** Total de ejercicios del día, si el día sigue existiendo en las rutinas cargadas. */
  total: number | null;
  firstAt: string;
  lastAt: string;
  checks: CheckItem[];
}

/** Agrupa los checks por (fecha local, día de rutina), de la sesión más reciente a la más vieja. */
export function buildSessions(checks: CheckItem[], routines: Routine[]): Session[] {
  const dayIndex = new Map<string, RoutineDay>();
  for (const r of routines) for (const d of r.days) dayIndex.set(d.id, d);

  const map = new Map<string, Session>();
  for (const c of checks) {
    const date = checkLocalDate(c);
    const key = `${date}|${c.day.id}`;
    let s = map.get(key);
    if (!s) {
      const day = dayIndex.get(c.day.id);
      s = {
        date,
        routineName: c.routine.name,
        dayId: c.day.id,
        dayTitle: c.day.title,
        completedIds: new Set(),
        total: day ? day.exercises.length : null,
        firstAt: c.completedAt,
        lastAt: c.completedAt,
        checks: [],
      };
      map.set(key, s);
    }
    s.checks.push(c);
    if (c.exercise) s.completedIds.add(c.exercise.id);
    else {
      const day = dayIndex.get(c.day.id);
      for (const e of day?.exercises ?? []) s.completedIds.add(e.id);
    }
    if (c.completedAt < s.firstAt) s.firstAt = c.completedAt;
    if (c.completedAt > s.lastAt) s.lastAt = c.completedAt;
  }
  return [...map.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || b.lastAt.localeCompare(a.lastAt),
  );
}

export interface Adherence {
  sessions: number;
  done: number;
  planned: number;
  /** `null` si no hay datos suficientes para calcularla. */
  percent: number | null;
}

/** Adherencia: ejercicios tildados / ejercicios de los días entrenados (solo días conocidos). */
export function adherence(sessions: Session[]): Adherence {
  let done = 0;
  let planned = 0;
  for (const s of sessions) {
    if (s.total === null) continue;
    done += Math.min(s.completedIds.size, s.total);
    planned += s.total;
  }
  return {
    sessions: sessions.length,
    done,
    planned,
    percent: planned > 0 ? percent(done, planned) : null,
  };
}

/** Días entre dos fechas locales (inclusive). */
export const daysBetween = (fromKey: string, toKey: string): number =>
  Math.round((parseDateKey(toKey).getTime() - parseDateKey(fromKey).getTime()) / DAY_MS) + 1;

/**
 * ExerciseDB devuelve los pasos como "Step:1 Apoyá…". La pantalla ya numera cada paso, así que se
 * quita ese prefijo para no mostrar "1 Step:1 …".
 */
export const cleanStep = (step: string): string =>
  step.replace(/^\s*step\s*:?\s*\d+\s*[:.)-]?\s*/i, '').trim();

/** Cliente para un check nuevo: el `clientId` hace idempotente el reintento. */
export function newClientId(): string {
  return globalThis.crypto.randomUUID();
}
