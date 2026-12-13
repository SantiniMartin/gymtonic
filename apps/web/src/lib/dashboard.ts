/** Dashboard administrativo: tipos, llamadas a la API y helpers de rango. */
import { api, apiBlob } from './api';

export interface DashboardMonth {
  period: string;
  income: number;
  payments: number;
  payroll: number;
  balance: number;
}

export interface Dashboard {
  range: { from: string; to: string };
  members: { active: number; new: number; left: number };
  delinquency: { members: number; amountOwed: number };
  monthly: DashboardMonth[];
  access: {
    total: number;
    byDay: { date: string; count: number }[];
    byHour: { hour: number; count: number }[];
  };
}

export type MemberPaymentStatus = 'UP_TO_DATE' | 'DUE_SOON' | 'DEBT_ONE' | 'DEBT_TWO_OR_MORE';

export const PORTFOLIO_STATUSES: MemberPaymentStatus[] = [
  'UP_TO_DATE',
  'DUE_SOON',
  'DEBT_ONE',
  'DEBT_TWO_OR_MORE',
];

export type PortfolioCounts = Record<MemberPaymentStatus, number>;

export type ReportType = 'ingresos' | 'estado-pagos' | 'nomina' | 'accesos' | 'dashboard';

const two = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** Rango de los últimos `months` meses: desde el día 1 del primero hasta hoy. */
export function lastMonthsRange(months = 6, today = new Date()): { from: string; to: string } {
  const start = new Date(today.getFullYear(), today.getMonth() - (months - 1), 1);
  return { from: isoDate(start), to: isoDate(today) };
}

export function fetchDashboard(from: string, to: string): Promise<Dashboard> {
  return api<Dashboard>(`/admin/dashboard?from=${from}&to=${to}`);
}

/** Cantidad de alumnos por estado de pagos: usa solo el `total` de cada listado. */
export async function fetchPortfolio(): Promise<PortfolioCounts> {
  const totals = await Promise.all(
    PORTFOLIO_STATUSES.map((status) =>
      api<{ total: number }>(`/admin/members/payments-status?status=${status}&pageSize=1`),
    ),
  );
  return Object.fromEntries(
    PORTFOLIO_STATUSES.map((status, i) => [status, totals[i]!.total]),
  ) as PortfolioCounts;
}

export function fetchReport(type: ReportType, from: string, to: string) {
  return apiBlob(`/admin/reports/${type}.xlsx?from=${from}&to=${to}`);
}
