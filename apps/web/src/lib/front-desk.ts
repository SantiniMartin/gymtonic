/** Mesa de entrada: tipos y reglas de presentación de cuentas, cobros y tarifas. */
import { periodLabel } from './billing';
import type { Invoice } from './home';

export type PaymentStatusFilter = 'UP_TO_DATE' | 'DUE_SOON' | 'DEBT_ONE' | 'DEBT_TWO_OR_MORE';
export type ManualMethod = 'CASH' | 'TRANSFER';

export interface MemberStatusItem {
  memberId: string;
  firstName: string;
  lastName: string;
  email: string;
  status: PaymentStatusFilter;
  overdueInvoicesCount: number;
  overdueAmount: number;
  balance: number;
  nextDueDate: string | null;
}

export interface StatusPage {
  items: MemberStatusItem[];
  total: number;
}

export interface AccountPayment {
  id: string;
  invoiceId: string;
  period: string;
  method: 'MERCADOPAGO' | 'CASH' | 'TRANSFER';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
  amount: number;
  createdAt: string;
}

export interface MemberAccount {
  member: { id: string; firstName: string; lastName: string; email: string };
  summary: {
    paymentStatus: PaymentStatusFilter;
    overdueInvoicesCount: number;
    balance: number;
  };
  invoices: Invoice[];
  payments: AccountPayment[];
}

export interface Price {
  id: string;
  amount: number;
  /** YYYY-MM-DD */
  validFrom: string;
}

export interface BillingJobResult {
  period: string;
  createdCount: number;
  skippedCount: number;
  markedOverdueCount: number;
}

export const PAGE_SIZE = 8;

/** Cuotas vencidas a partir de las cuales se niega el ingreso (regla del API). */
export const BLOCKED_FROM = 2;

export const STATUS_LABELS: Record<PaymentStatusFilter, { label: string; access: string }> = {
  UP_TO_DATE: { label: 'Al día', access: 'ALLOWED' },
  DUE_SOON: { label: 'Vence pronto', access: 'ALLOWED' },
  DEBT_ONE: { label: 'Adeuda 1', access: 'WARNED' },
  DEBT_TWO_OR_MORE: { label: 'Bloqueado', access: 'DENIED' },
};

export const METHOD_LABELS: Record<AccountPayment['method'], string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  MERCADOPAGO: 'Mercado Pago',
};

const ARS = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** A diferencia del formato del portal, no redondea: es plata que se cobra en caja. */
export const money = (amount: number): string => ARS.format(amount);

export function statusPath(q: {
  status: PaymentStatusFilter | '';
  search: string;
  page: number;
  pageSize?: number;
}): string {
  const params = new URLSearchParams();
  if (q.status) params.set('status', q.status);
  if (q.search) params.set('search', q.search);
  params.set('page', String(q.page));
  params.set('pageSize', String(q.pageSize ?? PAGE_SIZE));
  return `/admin/members/payments-status?${params.toString()}`;
}

/** "2026-12-10" → "10/12/2026". */
export const formatDate = (key: string): string => key.slice(0, 10).split('-').reverse().join('/');

/** Vencida por estado o por fecha (`today` es YYYY-MM-DD). */
export const isOverdue = (invoice: Invoice, today: string): boolean =>
  invoice.status !== 'PAID' && (invoice.status === 'OVERDUE' || invoice.dueDate < today);

export function invoiceLabel(invoice: Invoice, today: string): string {
  const state = isOverdue(invoice, today) ? 'Vencida' : `Vence ${formatDate(invoice.dueDate)}`;
  return `Cuota ${periodLabel(invoice.period)} (${state})`;
}

export type PriceState = 'current' | 'scheduled' | 'previous';

/** `currentId` es el precio que el API da como vigente hoy. */
export function priceState(price: Price, currentId: string | null, today: string): PriceState {
  if (price.id === currentId) return 'current';
  return price.validFrom > today ? 'scheduled' : 'previous';
}

/** Fecha de hoy en UTC, que es contra la que el API valida `validFrom`. */
export const utcToday = (now = new Date()): string => now.toISOString().slice(0, 10);
