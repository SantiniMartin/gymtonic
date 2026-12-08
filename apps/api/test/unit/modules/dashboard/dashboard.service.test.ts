import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardQueryDto } from '../../../../src/modules/dashboard/dashboard.dto.js';
import { dashboardRepository } from '../../../../src/modules/dashboard/dashboard.repository.js';
import { dashboardService } from '../../../../src/modules/dashboard/dashboard.service.js';

vi.mock('../../../../src/modules/dashboard/dashboard.repository.js', () => ({
  dashboardRepository: {
    incomeByMonth: vi.fn(),
    payrollByPeriod: vi.fn(),
    countActiveMembers: vi.fn(),
    countNewMembers: vi.fn(),
    countLeftMembers: vi.fn(),
    overdueDebt: vi.fn(),
    accessByDay: vi.fn(),
    accessByHour: vi.fn(),
  },
}));

const NOW = new Date('2026-12-08T15:00:00.000Z');
const query = DashboardQueryDto.fromQuery({ from: '2026-11-01', to: '2026-12-31' }, NOW);

describe('DashboardService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(dashboardRepository.incomeByMonth).mockResolvedValue([
      { period: '2026-11', total: 60000, payments: 2 },
    ]);
    vi.mocked(dashboardRepository.payrollByPeriod).mockResolvedValue([
      { period: '2026-11', total: 25000 },
      { period: '2026-12', total: 1000 },
    ]);
    vi.mocked(dashboardRepository.countActiveMembers).mockResolvedValue(5);
    vi.mocked(dashboardRepository.countNewMembers).mockResolvedValue(1);
    vi.mocked(dashboardRepository.countLeftMembers).mockResolvedValue(0);
    vi.mocked(dashboardRepository.overdueDebt).mockResolvedValue({ members: 2, amount: 75000 });
    vi.mocked(dashboardRepository.accessByDay).mockResolvedValue([
      { date: '2026-11-03', count: 3 },
      { date: '2026-11-04', count: 5 },
    ]);
    vi.mocked(dashboardRepository.accessByHour).mockResolvedValue([
      { hour: 8, count: 3 },
      { hour: 19, count: 5 },
    ]);
  });

  it('arma un renglón por mes con ingresos, nómina y diferencia', async () => {
    const result = await dashboardService.getDashboard(query, NOW);

    expect(result.monthly).toEqual([
      { period: '2026-11', income: 60000, payments: 2, payroll: 25000, balance: 35000 },
      { period: '2026-12', income: 0, payments: 0, payroll: 1000, balance: -1000 },
    ]);
  });

  it('devuelve alumnos, morosidad y rango', async () => {
    const result = await dashboardService.getDashboard(query, NOW);

    expect(result.range).toEqual({ from: '2026-11-01', to: '2026-12-31' });
    expect(result.members).toEqual({ active: 5, new: 1, left: 0 });
    expect(result.delinquency).toEqual({ members: 2, amountOwed: 75000 });
  });

  it('la morosidad se calcula con la fecha de hoy en Argentina', async () => {
    await dashboardService.getDashboard(query, NOW);

    expect(dashboardRepository.overdueDebt).toHaveBeenCalledWith(
      new Date('2026-12-08T00:00:00.000Z'),
    );
  });

  it('completa las 24 horas y suma el total de ingresos', async () => {
    const result = await dashboardService.getDashboard(query, NOW);

    expect(result.access.total).toBe(8);
    expect(result.access.byHour).toHaveLength(24);
    expect(result.access.byHour[8]).toEqual({ hour: 8, count: 3 });
    expect(result.access.byHour[19]).toEqual({ hour: 19, count: 5 });
    expect(result.access.byHour[0]).toEqual({ hour: 0, count: 0 });
  });

  it('pasa los límites del rango al repository', async () => {
    await dashboardService.getDashboard(query, NOW);

    expect(dashboardRepository.incomeByMonth).toHaveBeenCalledWith(
      new Date('2026-11-01T03:00:00.000Z'),
      new Date('2027-01-01T03:00:00.000Z'),
    );
    expect(dashboardRepository.payrollByPeriod).toHaveBeenCalledWith('2026-11', '2026-12');
  });
});
