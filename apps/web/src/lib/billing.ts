/** Helpers de "Mis cuotas y pagos" (puros, sin red ni DOM). */
import type { Invoice } from './home';

export interface CurrentPrice {
  id: string;
  amount: number;
  /** YYYY-MM-DD */
  validFrom: string;
}

export interface Checkout {
  paymentId: string;
  externalId: string;
  invoiceId: string;
  period: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  checkoutUrl: string;
}

export interface WebhookResult {
  paymentId: string;
  externalId: string;
  invoiceId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  processed: boolean;
  duplicate: boolean;
}

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

/** "2027-01" → "Enero 2027" */
export function periodLabel(period: string): string {
  const [y, m] = period.split('-');
  const month = MONTHS[Number(m) - 1];
  return month ? `${month} ${y}` : period;
}

/** Cuotas impagas de la más antigua a la más nueva (las vencidas quedan primero por fecha). */
export function unpaidInvoices(invoices: Invoice[]): Invoice[] {
  return invoices
    .filter((i) => i.status !== 'PAID')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Cuotas abonadas de la más reciente a la más vieja. */
export function paidInvoices(invoices: Invoice[]): Invoice[] {
  return invoices
    .filter((i) => i.status === 'PAID')
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

export type AccessLevel = 'ok' | 'notice' | 'blocked';

/** Regla de acceso según cuotas vencidas: 0 al día · 1 ingreso con aviso · 2 o más bloqueado. */
export function accessRule(overdueCount: number): { level: AccessLevel; text: string } {
  if (overdueCount <= 0) {
    return { level: 'ok', text: 'Estás al día: tu acceso está habilitado.' };
  }
  if (overdueCount === 1) {
    return {
      level: 'notice',
      text: 'Tenés 1 cuota vencida: podés ingresar con aviso. Regularizala para evitar el bloqueo.',
    };
  }
  return {
    level: 'blocked',
    text: `Tenés ${overdueCount} cuotas vencidas: el acceso está bloqueado hasta que te pongas al día.`,
  };
}

/** "03/12" a partir de un instante ISO, en hora local. */
export function formatDayMonth(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
