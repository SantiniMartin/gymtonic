import { HttpError } from '../../lib/http-error.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
/** Argentina no usa horario de verano: siempre UTC-3. */
const AR_OFFSET = '-03:00';
const AR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

function isRealDate(value: string): boolean {
  if (!DATE_ONLY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Descarta fechas que no existen, como 2026-02-30.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Fecha de hoy en Argentina, como YYYY-MM-DD. */
export function todayInArgentina(now: Date = new Date()): string {
  return new Date(now.getTime() - AR_OFFSET_MS).toISOString().slice(0, 10);
}

/** Primer y último día del mes en curso (hora de Argentina). */
function currentMonthRange(now: Date): { from: string; to: string } {
  const [year, month] = todayInArgentina(now).split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

// ───────────────────────── DTO de entrada ─────────────────────────

/** GET /api/admin/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD */
export class DashboardQueryDto {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {}

  /** Inicio del rango (inclusive), como instante UTC. */
  get fromDate(): Date {
    return new Date(`${this.from}T00:00:00.000${AR_OFFSET}`);
  }

  /** Fin del rango (exclusivo): la medianoche posterior al día `to`. */
  get toExclusive(): Date {
    return new Date(new Date(`${this.to}T00:00:00.000${AR_OFFSET}`).getTime() + DAY_MS);
  }

  /** Mes inicial y final del rango, como YYYY-MM. */
  get fromPeriod(): string {
    return this.from.slice(0, 7);
  }

  get toPeriod(): string {
    return this.to.slice(0, 7);
  }

  static fromQuery(query: Record<string, unknown>, now: Date = new Date()): DashboardQueryDto {
    const fromRaw = typeof query.from === 'string' ? query.from.trim() : '';
    const toRaw = typeof query.to === 'string' ? query.to.trim() : '';

    if (!fromRaw && !toRaw) {
      const range = currentMonthRange(now);
      return new DashboardQueryDto(range.from, range.to);
    }

    const errors: string[] = [];
    if (!fromRaw || !toRaw) {
      errors.push('from y to: deben enviarse juntos (YYYY-MM-DD) o no enviarse ninguno');
    } else {
      if (!isRealDate(fromRaw)) errors.push('from: debe ser una fecha válida YYYY-MM-DD');
      if (!isRealDate(toRaw)) errors.push('to: debe ser una fecha válida YYYY-MM-DD');
      if (errors.length === 0) {
        if (fromRaw > toRaw) {
          errors.push('from: no puede ser posterior a to');
        } else {
          const days =
            (Date.parse(`${toRaw}T00:00:00Z`) - Date.parse(`${fromRaw}T00:00:00Z`)) / DAY_MS + 1;
          if (days > MAX_RANGE_DAYS)
            errors.push(`El rango no puede superar ${MAX_RANGE_DAYS} días`);
        }
      }
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new DashboardQueryDto(fromRaw, toRaw);
  }
}

// ───────────────────────── DTO de salida ─────────────────────────

export interface MonthlyRowDto {
  period: string;
  /** Pagos aprobados del mes. */
  income: number;
  payments: number;
  /** Nómina pagada del período. */
  payroll: number;
  /** income - payroll */
  balance: number;
}

export interface DashboardResponseDto {
  range: { from: string; to: string };
  members: { active: number; new: number; left: number };
  delinquency: { members: number; amountOwed: number };
  monthly: MonthlyRowDto[];
  access: {
    total: number;
    byDay: { date: string; count: number }[];
    byHour: { hour: number; count: number }[];
  };
}
