import {
  todayInArgentina,
  type DashboardQueryDto,
  type DashboardResponseDto,
  type MonthlyRowDto,
} from './dashboard.dto.js';
import { dashboardRepository } from './dashboard.repository.js';

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Lista todos los meses (YYYY-MM) entre dos períodos, ambos inclusive. */
function monthsBetween(fromPeriod: string, toPeriod: string): string[] {
  const [fromYear, fromMonth] = fromPeriod.split('-').map(Number) as [number, number];
  const [toYear, toMonth] = toPeriod.split('-').map(Number) as [number, number];
  const count = (toYear - fromYear) * 12 + (toMonth - fromMonth);
  const periods: string[] = [];
  for (let i = 0; i <= count; i++) {
    const index = fromMonth - 1 + i;
    const year = fromYear + Math.floor(index / 12);
    const month = (index % 12) + 1;
    periods.push(`${year}-${String(month).padStart(2, '0')}`);
  }
  return periods;
}

export class DashboardService {
  async getDashboard(
    query: DashboardQueryDto,
    now: Date = new Date(),
  ): Promise<DashboardResponseDto> {
    const { fromDate, toExclusive } = query;
    const today = new Date(`${todayInArgentina(now)}T00:00:00.000Z`);

    const [income, payroll, active, created, left, debt, byDay, byHour] = await Promise.all([
      dashboardRepository.incomeByMonth(fromDate, toExclusive),
      dashboardRepository.payrollByPeriod(query.fromPeriod, query.toPeriod),
      dashboardRepository.countActiveMembers(),
      dashboardRepository.countNewMembers(fromDate, toExclusive),
      dashboardRepository.countLeftMembers(fromDate, toExclusive),
      dashboardRepository.overdueDebt(today),
      dashboardRepository.accessByDay(fromDate, toExclusive),
      dashboardRepository.accessByHour(fromDate, toExclusive),
    ]);

    const incomeByPeriod = new Map(income.map((row) => [row.period, row]));
    const payrollByPeriod = new Map(payroll.map((row) => [row.period, row.total]));

    // Un renglón por cada mes del rango, aunque no tenga movimientos.
    const monthly: MonthlyRowDto[] = monthsBetween(query.fromPeriod, query.toPeriod).map(
      (period) => {
        const incomeTotal = incomeByPeriod.get(period)?.total ?? 0;
        const payrollTotal = payrollByPeriod.get(period) ?? 0;
        return {
          period,
          income: round2(incomeTotal),
          payments: incomeByPeriod.get(period)?.payments ?? 0,
          payroll: round2(payrollTotal),
          balance: round2(incomeTotal - payrollTotal),
        };
      },
    );

    const hourCounts = new Map(byHour.map((row) => [row.hour, row.count]));

    return {
      range: { from: query.from, to: query.to },
      members: { active, new: created, left },
      delinquency: { members: debt.members, amountOwed: round2(debt.amount) },
      monthly,
      access: {
        total: byDay.reduce((sum, row) => sum + row.count, 0),
        byDay,
        byHour: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          count: hourCounts.get(hour) ?? 0,
        })),
      },
    };
  }
}

export const dashboardService = new DashboardService();
