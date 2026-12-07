import { AccessResult } from '@prisma/client';
import { BUSINESS_RULES } from '../../config/business-rules.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ventana en segundos para evitar registros duplicados por doble escaneo accidental. */
export const ACCESS_SCAN_DEDUPE_SECONDS = 30;

export interface AccessEvaluation {
  result: AccessResult;
  reason: string;
  warning: string | null;
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function formatDayMonth(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

/**
 * Función pura que evalúa el acceso de un alumno según sus cuotas impagas vencidas
 * y su próximo vencimiento, usando las constantes de `BUSINESS_RULES`.
 */
export function evaluateAccess(
  unpaidCount: number,
  nextDueDate: Date | null,
  today: Date = new Date(),
): AccessEvaluation {
  if (unpaidCount >= BUSINESS_RULES.ACCESS_DENIED_INVOICES) {
    return {
      result: AccessResult.DENIED,
      reason: 'Adeuda 2 o más cuotas — acercate a mesa de entrada',
      warning: null,
    };
  }

  if (unpaidCount >= BUSINESS_RULES.DEBT_WARNING_INVOICES) {
    const label = unpaidCount === 1 ? 'Adeuda 1 cuota' : `Adeuda ${unpaidCount} cuotas`;
    return {
      result: AccessResult.WARNED,
      reason: label,
      warning: label,
    };
  }

  if (nextDueDate) {
    const todayStart = startOfUtcDay(today);
    const dueStart = startOfUtcDay(nextDueDate);
    const daysUntilDue = Math.floor((dueStart.getTime() - todayStart.getTime()) / DAY_MS);

    if (daysUntilDue >= 0 && daysUntilDue <= BUSINESS_RULES.DUE_SOON_NOTICE_DAYS) {
      const ddmm = formatDayMonth(dueStart);
      return {
        result: AccessResult.ALLOWED,
        reason: `Al día (cuota vence el ${ddmm})`,
        warning: `Tu cuota vence el ${ddmm}`,
      };
    }
  }

  return {
    result: AccessResult.ALLOWED,
    reason: 'Al día',
    warning: null,
  };
}
