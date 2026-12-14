/** Nómina vista por el administrador y corrección de turnos. */
import type { Payroll, Shift } from './shifts';

export interface AdminPayroll extends Payroll {
  trainer: { id: string; firstName: string; lastName: string; email: string };
}

export interface GenerateResult {
  period: string;
  generatedCount: number;
  updatedCount: number;
  skippedPaidCount: number;
}

/** Primer y último día del mes. El API arma las nóminas por mes en UTC, igual que este filtro. */
export function periodRange(period: string): { from: string; to: string } {
  const [year, month] = period.split('-').map(Number);
  const last = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${last}` };
}

export function payrollTotals(items: AdminPayroll[]) {
  const sum = (list: AdminPayroll[]) => list.reduce((total, p) => total + p.total, 0);
  const paid = items.filter((p) => p.status === 'PAID');
  const pending = items.filter((p) => p.status === 'PENDING');
  return {
    total: sum(items),
    pending: sum(pending),
    paid: sum(paid),
    pendingCount: pending.length,
    paidCount: paid.length,
  };
}

/** Valores de los campos del formulario de corrección, en hora local. */
export interface ShiftForm {
  date: string;
  checkIn: string;
  checkOut: string;
}

const two = (n: number) => String(n).padStart(2, '0');
export const dateField = (d: Date) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const timeField = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

export function shiftForm(shift: Shift): ShiftForm {
  const checkIn = new Date(shift.checkIn);
  return {
    date: dateField(checkIn),
    checkIn: timeField(checkIn),
    checkOut: shift.checkOut ? timeField(new Date(shift.checkOut)) : '',
  };
}

const at = (date: string, time: string, plusDays = 0): Date => {
  const d = new Date(`${date}T${time}:00`);
  d.setDate(d.getDate() + plusDays);
  return d;
};

/** Ingreso y egreso del formulario. Una salida anterior al ingreso es del día siguiente. */
export function formTimes(form: ShiftForm) {
  if (!form.date || !form.checkIn) return null;
  const checkIn = at(form.date, form.checkIn);
  const overnight = form.checkOut !== '' && form.checkOut < form.checkIn;
  const checkOut = form.checkOut ? at(form.date, form.checkOut, overnight ? 1 : 0) : null;
  return {
    checkIn,
    checkOut,
    overnight,
    minutes: checkOut ? Math.round((+checkOut - +checkIn) / 60000) : null,
  };
}

const sameMinute = (a: Date, b: string) =>
  Math.floor(+a / 60000) === Math.floor(+new Date(b) / 60000);

/**
 * Lo que cambia respecto del turno original. Los campos sin tocar no se envían, para no
 * perder los segundos del fichaje.
 */
export function shiftCorrection(shift: Shift, form: ShiftForm) {
  const times = formTimes(form);
  if (!times) return null;
  const { checkIn, checkOut, overnight, minutes } = times;

  const changes: { checkIn?: string; checkOut?: string } = {};
  if (!sameMinute(checkIn, shift.checkIn)) changes.checkIn = checkIn.toISOString();
  if (checkOut && !(shift.checkOut && sameMinute(checkOut, shift.checkOut))) {
    changes.checkOut = checkOut.toISOString();
  }

  return { changes, overnight, minutes };
}
