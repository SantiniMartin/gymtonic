/** Recepción QR: tipos y reglas de presentación del resultado de un escaneo. */
import { periodLabel } from './billing';
import type { Invoice } from './home';
import { formatDate, isOverdue, money } from './front-desk';
import { addDays } from './routines';

export type AccessResult = 'ALLOWED' | 'WARNED' | 'DENIED';

interface AccessMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface ScanResult {
  id: string;
  result: AccessResult;
  reason: string | null;
  warning: string | null;
  unpaidInvoices: number;
  nextDueDate: string | null;
  scannedAt: string;
  duplicate: boolean;
  member: AccessMember;
}

export interface AccessLog {
  id: string;
  result: AccessResult;
  reason: string | null;
  unpaidInvoices: number;
  scannedAt: string;
  member: AccessMember;
}

export const RESULT_LABELS: Record<AccessResult, string> = {
  ALLOWED: 'Permitido',
  WARNED: 'Adeuda 1',
  DENIED: 'Bloqueado 2+',
};

export const RESULT_BADGE = {
  ALLOWED: 'accent',
  WARNED: 'warning',
  DENIED: 'danger',
} as const;

export function resultTitle(scan: ScanResult): string {
  if (scan.result === 'ALLOWED') return 'Acceso permitido';
  if (scan.result === 'WARNED') return 'Acceso permitido con aviso';
  // También se niega el ingreso a una cuenta inactiva, sin deuda de por medio.
  return scan.unpaidInvoices > 0 ? 'Acceso denegado por morosidad' : 'Acceso denegado';
}

/** "Adeuda Noviembre 2026 + Diciembre 2026 (total $ 58.000)" y sus vencimientos. */
export function debtDetail(invoices: Invoice[], today: string) {
  const overdue = invoices
    .filter((i) => isOverdue(i, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (overdue.length === 0) return null;

  const total = overdue.reduce((sum, i) => sum + i.amount, 0);
  return {
    summary: `Adeuda ${overdue.map((i) => periodLabel(i.period)).join(' + ')} (total ${money(total)})`,
    dueDates: `Vencimientos: ${overdue
      .map((i) => `${formatDate(i.dueDate)} (${money(i.amount)})`)
      .join(' + ')}`,
  };
}

/**
 * El API filtra por día UTC: se pide una ventana más ancha y se filtra por la fecha local
 * (`isToday`), para no perder los ingresos de la noche.
 */
export function logsPath(today: string, result: AccessResult | ''): string {
  const params = new URLSearchParams({
    from: addDays(today, -1),
    to: addDays(today, 1),
    pageSize: '100',
  });
  if (result) params.set('result', result);
  return `/admin/access-logs?${params.toString()}`;
}

export const timeOf = (iso: string): string =>
  new Date(iso).toLocaleTimeString('es-AR', { hour12: false });
