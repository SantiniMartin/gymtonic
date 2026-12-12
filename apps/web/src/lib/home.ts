/**
 * Tipos y cálculos del inicio del socio (`/member`). Son funciones puras para poder probarlas
 * sin red ni DOM.
 */

export interface QrToken {
  token: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export type InvoiceStatus = 'PENDING' | 'PAID' | 'OVERDUE';

export interface Invoice {
  id: string;
  /** Formato YYYY-MM. */
  period: string;
  amount: number;
  /** YYYY-MM-DD */
  dueDate: string;
  status: InvoiceStatus;
  paidAt: string | null;
}

export interface ProgressEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
}

export interface RoutineExercise {
  id: string;
  order: number;
  sets: number;
  reps: string;
  restSec: number | null;
  weightKg: number | null;
  exercise: { name: string; externalId?: string };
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
  days: RoutineDay[];
}

export interface HistoryCheck {
  day: { id: string };
  exercise: { id: string } | null;
}

export interface HistoryDateGroup {
  date: string;
  routines: { routineId: string; checks: HistoryCheck[] }[];
}

export interface WeeklySlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

// ───────────────────────────── Fechas ─────────────────────────────

/** Fecha local en formato YYYY-MM-DD (no usa UTC: el "hoy" del socio es el de su reloj). */
export function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parsea YYYY-MM-DD como fecha local a las 00:00. */
export function parseDateKey(key: string): Date {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** "Lunes 7 de diciembre" */
export function formatLongDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/** "10/01/2027" */
export function formatShortDate(key: string): string {
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
}

export function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buen día';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

// ───────────────────────────── Números ─────────────────────────────

const ARS = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

export const formatMoney = (amount: number): string => ARS.format(amount);

/** 78.4 → "78,4" */
export function formatDecimal(value: number, digits = 1): string {
  return value.toLocaleString('es-AR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

// ───────────────────────────── Membresía ─────────────────────────────

export type MembershipState = 'ok' | 'due-soon' | 'overdue' | 'none';

export interface MembershipSummary {
  state: MembershipState;
  /** Cuota que se muestra: la impaga más antigua o, si está al día, la última. */
  invoice: Invoice | null;
  /** Vencimiento de la próxima cuota impaga, si existe. */
  nextDueDate: string | null;
  overdueCount: number;
}

/** Días de anticipación desde los que una cuota pendiente se considera "próxima a vencer". */
export const DUE_SOON_DAYS = 7;

export function summarizeMembership(invoices: Invoice[], today: Date): MembershipSummary {
  if (invoices.length === 0) {
    return { state: 'none', invoice: null, nextDueDate: null, overdueCount: 0 };
  }

  const byDue = [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const unpaid = byDue.filter((i) => i.status !== 'PAID');
  const overdue = unpaid.filter((i) => i.status === 'OVERDUE');

  if (overdue.length > 0) {
    return {
      state: 'overdue',
      invoice: overdue[0] ?? null,
      nextDueDate: overdue[0]?.dueDate ?? null,
      overdueCount: overdue.length,
    };
  }

  const next = unpaid[0] ?? null;
  if (next) {
    const days = Math.ceil((parseDateKey(next.dueDate).getTime() - startOfDay(today)) / 86_400_000);
    return {
      state: days <= DUE_SOON_DAYS ? 'due-soon' : 'ok',
      invoice: next,
      nextDueDate: next.dueDate,
      overdueCount: 0,
    };
  }

  const last = byDue[byDue.length - 1] ?? null;
  return { state: 'ok', invoice: last, nextDueDate: null, overdueCount: 0 };
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// ───────────────────────────── Peso ─────────────────────────────

export interface WeightSummary {
  weightKg: number;
  /** Diferencia contra el registro anterior; `null` si es el único. */
  deltaKg: number | null;
  bmi: number | null;
  date: string;
}

/** `entries` llega ordenado de más viejo a más nuevo (así lo devuelve la API). */
export function summarizeWeight(entries: ProgressEntry[]): WeightSummary | null {
  const withWeight = entries.filter((e) => e.weightKg !== null);
  const last = withWeight[withWeight.length - 1];
  if (!last || last.weightKg === null) return null;

  const prev = withWeight[withWeight.length - 2];
  const deltaKg =
    prev && prev.weightKg !== null ? Math.round((last.weightKg - prev.weightKg) * 10) / 10 : null;

  return { weightKg: last.weightKg, deltaKg, bmi: last.bmi, date: last.date };
}

// ───────────────────────────── Rutina de hoy ─────────────────────────────

export interface TodayWorkout {
  routineName: string;
  day: RoutineDay;
  total: number;
  completed: number;
  completedIds: Set<string>;
}

/**
 * Entrenamiento que toca hoy: el primer día de una rutina activa cuyo `dayOfWeek` coincide.
 * Devuelve `null` si hoy no hay nada programado (día de descanso).
 */
export function pickTodayWorkout(
  routines: Routine[],
  checksToday: HistoryCheck[],
  today: Date,
): TodayWorkout | null {
  for (const routine of routines) {
    const day = routine.days.find((d) => d.dayOfWeek === today.getDay());
    if (!day) continue;

    const completedIds = new Set(
      checksToday
        .filter((c) => c.day.id === day.id && c.exercise)
        .map((c) => c.exercise?.id as string),
    );
    const dayDone = checksToday.some((c) => c.day.id === day.id && c.exercise === null);
    const exercises = [...day.exercises].sort((a, b) => a.order - b.order);
    const completed = dayDone
      ? exercises.length
      : exercises.filter((e) => completedIds.has(e.id)).length;

    return {
      routineName: routine.name,
      day: { ...day, exercises },
      total: exercises.length,
      completed,
      completedIds: dayDone ? new Set(exercises.map((e) => e.id)) : completedIds,
    };
  }
  return null;
}

// ───────────────────────────── Próxima sesión ─────────────────────────────

export interface NextSession {
  slot: WeeklySlot;
  /** 0 = hoy. */
  inDays: number;
}

/**
 * Próxima franja horaria declarada. Si hoy hay una y todavía no terminó, es la de hoy; si no, la
 * siguiente de la semana.
 */
export function pickNextSession(slots: WeeklySlot[], now: Date): NextSession | null {
  if (slots.length === 0) return null;
  const minutesNow = now.getHours() * 60 + now.getMinutes();

  let best: NextSession | null = null;
  let bestScore = Infinity;
  for (const slot of slots) {
    const [eh = '0', em = '0'] = slot.endTime.split(':');
    const [sh = '0', sm = '0'] = slot.startTime.split(':');
    const endMin = Number(eh) * 60 + Number(em);
    let inDays = (slot.dayOfWeek - now.getDay() + 7) % 7;
    if (inDays === 0 && endMin <= minutesNow) inDays = 7;
    const score = inDays * 1440 + Number(sh) * 60 + Number(sm);
    if (score < bestScore) {
      bestScore = score;
      best = { slot, inDays };
    }
  }
  return best;
}

// ───────────────────────────── QR ─────────────────────────────

/**
 * Segundos hasta que hay que pedir un QR nuevo: se renueva `RENEW_MARGIN_SECONDS` antes del
 * vencimiento para que el que se muestra en recepción nunca esté vencido.
 */
export const RENEW_MARGIN_SECONDS = 10;

export function secondsLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
}

/** 42 → "00:42" */
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Versión abreviada del token para mostrarlo en pantalla; lo que se copia es el token completo. */
export function shortToken(token: string): string {
  return token.length <= 22 ? token : `${token.slice(0, 10)}…${token.slice(-8)}`;
}
