import { BUSINESS_RULES } from '../../config/business-rules.js';
import { addDaysToDateKey } from '../../lib/gym-time.js';

/** Cuota sin pagar de un alumno: solo lo necesario para decidir el aviso. */
export interface UnpaidInvoice {
  /** Vencimiento como "YYYY-MM-DD". */
  dueDate: string;
  status: 'PENDING' | 'OVERDUE';
}

export type NoticeType = 'DUE_SOON' | 'DEBT_ONE' | 'ACCESS_BLOCKED';

export interface Notice {
  type: NoticeType;
  title: string;
  body: string;
}

/** "2026-12-10" → "10/12/2026". */
function formatDay(dateKey: string): string {
  const [year, month, day] = dateKey.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Decide qué aviso corresponde a un alumno el día `todayKey` (día local del gimnasio).
 * Usa el mismo criterio que el control de acceso por QR (computeMemberPaymentSummary):
 * una cuota está vencida si figura OVERDUE o su vencimiento es anterior a hoy.
 *
 * - 2 o más vencidas → ACCESS_BLOCKED
 * - 1 vencida        → DEBT_ONE
 * - ninguna vencida y la próxima vence en los próximos DUE_SOON_NOTICE_DAYS días → DUE_SOON
 * - en otro caso no corresponde ningún aviso (null)
 */
export function noticeFor(unpaid: UnpaidInvoice[], todayKey: string): Notice | null {
  let overdue = 0;
  let nextDue: string | null = null;

  for (const invoice of unpaid) {
    if (invoice.status === 'OVERDUE' || invoice.dueDate < todayKey) {
      overdue += 1;
    } else if (nextDue === null || invoice.dueDate < nextDue) {
      nextDue = invoice.dueDate;
    }
  }

  if (overdue >= BUSINESS_RULES.ACCESS_DENIED_INVOICES) {
    return {
      type: 'ACCESS_BLOCKED',
      title: 'Acceso bloqueado por deuda',
      body: `Tenés ${overdue} cuotas vencidas sin pagar y tu acceso al gimnasio está bloqueado. Acercate a mesa de entrada para regularizar tu situación.`,
    };
  }

  if (overdue >= BUSINESS_RULES.DEBT_WARNING_INVOICES) {
    return {
      type: 'DEBT_ONE',
      title: 'Tenés una cuota vencida',
      body: 'Tenés 1 cuota vencida sin pagar. Regularizá tu situación para evitar que se bloquee tu acceso.',
    };
  }

  const limit = addDaysToDateKey(todayKey, BUSINESS_RULES.DUE_SOON_NOTICE_DAYS);
  if (nextDue !== null && nextDue <= limit) {
    return {
      type: 'DUE_SOON',
      title: 'Tu cuota está por vencer',
      body: `Tu cuota vence el ${formatDay(nextDue)}. Recordá abonarla para seguir entrenando sin inconvenientes.`,
    };
  }

  return null;
}
