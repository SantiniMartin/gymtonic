import { InvoiceStatus, PayrollStatus, Role, UserStatus } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

// En la base las fechas están en UTC; los días y las horas se agrupan en hora de Argentina.
// Los parámetros se pasan como texto ISO con ::timestamp: en `timestamp` se ignora la "Z",
// así que se compara tal cual contra el UTC guardado.

export interface IncomeRow {
  period: string;
  total: number;
  payments: number;
}

export interface PayrollRow {
  period: string;
  total: number;
}

export class DashboardRepository {
  /** Pagos aprobados por mes (suma y cantidad). */
  incomeByMonth(from: Date, toExclusive: Date): Promise<IncomeRow[]> {
    return prisma.$queryRaw<IncomeRow[]>`
      SELECT
        to_char(date_trunc('month', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires'), 'YYYY-MM') AS period,
        COALESCE(SUM("amount"), 0)::float8 AS total,
        COUNT(*)::int AS payments
      FROM "Payment"
      WHERE "status" = 'APPROVED'
        AND "createdAt" >= ${from.toISOString()}::timestamp
        AND "createdAt" < ${toExclusive.toISOString()}::timestamp
      GROUP BY 1
      ORDER BY 1`;
  }

  /** Nómina pagada por período (YYYY-MM). */
  async payrollByPeriod(fromPeriod: string, toPeriod: string): Promise<PayrollRow[]> {
    const rows = await prisma.payroll.groupBy({
      by: ['period'],
      where: { status: PayrollStatus.PAID, period: { gte: fromPeriod, lte: toPeriod } },
      _sum: { total: true },
      orderBy: { period: 'asc' },
    });
    return rows.map((row) => ({ period: row.period, total: row._sum.total?.toNumber() ?? 0 }));
  }

  /** Alumnos activos hoy. */
  countActiveMembers(): Promise<number> {
    return prisma.user.count({
      where: { role: Role.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
    });
  }

  /** Alumnos dados de alta dentro del rango. */
  countNewMembers(from: Date, toExclusive: Date): Promise<number> {
    return prisma.user.count({
      where: { role: Role.MEMBER, createdAt: { gte: from, lt: toExclusive } },
    });
  }

  /** Alumnos dados de baja (eliminados) dentro del rango. */
  countLeftMembers(from: Date, toExclusive: Date): Promise<number> {
    return prisma.user.count({
      where: { role: Role.MEMBER, deletedAt: { gte: from, lt: toExclusive } },
    });
  }

  /** Alumnos con cuotas vencidas sin pagar y monto total adeudado. */
  async overdueDebt(today: Date): Promise<{ members: number; amount: number }> {
    const rows = await prisma.invoice.groupBy({
      by: ['memberId'],
      where: {
        status: { not: InvoiceStatus.PAID },
        dueDate: { lt: today },
        member: { user: { role: Role.MEMBER, deletedAt: null } },
      },
      _sum: { amount: true },
    });
    const amount = rows.reduce((sum, row) => sum + (row._sum.amount?.toNumber() ?? 0), 0);
    return { members: rows.length, amount };
  }

  /** Ingresos al gimnasio (ALLOWED y WARNED) por día. */
  accessByDay(from: Date, toExclusive: Date): Promise<{ date: string; count: number }[]> {
    return prisma.$queryRaw<{ date: string; count: number }[]>`
      SELECT
        to_char("scannedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS count
      FROM "AccessLog"
      WHERE "result" IN ('ALLOWED', 'WARNED')
        AND "scannedAt" >= ${from.toISOString()}::timestamp
        AND "scannedAt" < ${toExclusive.toISOString()}::timestamp
      GROUP BY 1
      ORDER BY 1`;
  }

  /** Ingresos al gimnasio (ALLOWED y WARNED) por hora del día (0 a 23). */
  accessByHour(from: Date, toExclusive: Date): Promise<{ hour: number; count: number }[]> {
    return prisma.$queryRaw<{ hour: number; count: number }[]>`
      SELECT
        EXTRACT(HOUR FROM "scannedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires')::int AS hour,
        COUNT(*)::int AS count
      FROM "AccessLog"
      WHERE "result" IN ('ALLOWED', 'WARNED')
        AND "scannedAt" >= ${from.toISOString()}::timestamp
        AND "scannedAt" < ${toExclusive.toISOString()}::timestamp
      GROUP BY 1
      ORDER BY 1`;
  }
}

export const dashboardRepository = new DashboardRepository();
