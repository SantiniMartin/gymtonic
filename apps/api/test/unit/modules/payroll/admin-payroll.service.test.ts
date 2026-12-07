import { PayrollStatus, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';
import {
  GeneratePayrollDto,
  PayrollIdParamsDto,
  type AdminPayrollEntity,
} from '../../../../src/modules/payroll/payroll.dto.js';
import { payrollRepository } from '../../../../src/modules/payroll/payroll.repository.js';
import { payrollService } from '../../../../src/modules/payroll/payroll.service.js';

vi.mock('../../../../src/modules/payroll/payroll.repository.js', () => ({
  payrollRepository: {
    findActiveTrainersWithRates: vi.fn(),
    findByPeriod: vi.fn(),
    findById: vi.fn(),
    sumWorkedMinutes: vi.fn(),
    countActiveStudents: vi.fn(),
    upsertPendingPayroll: vi.fn(),
    markPaid: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: {
    create: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const TRAINER_1 = '22222222-2222-4222-8222-222222222222';
const TRAINER_2 = '33333333-3333-4333-8333-333333333333';
const TRAINER_3 = '44444444-4444-4444-8444-444444444444';
const PAYROLL_1 = '55555555-5555-4555-8555-555555555555';

function makePayroll(
  trainerId: string,
  status: PayrollStatus = PayrollStatus.PENDING,
  id = PAYROLL_1,
): AdminPayrollEntity {
  return {
    id,
    trainerId,
    period: '2026-11',
    hoursWorked: new Prisma.Decimal(10),
    studentsCount: 2,
    hoursAmount: new Prisma.Decimal(50000),
    studentsAmount: new Prisma.Decimal(20000),
    total: new Prisma.Decimal(70000),
    status,
    paidAt: status === PayrollStatus.PAID ? new Date('2026-12-01T12:00:00.000Z') : null,
    trainer: {
      user: {
        id: trainerId,
        firstName: 'Laura',
        lastName: 'Gomez',
        email: 'laura.gomez@gymtonic.local',
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DTOs de nómina admin', () => {
  it('GeneratePayrollDto valida formato YYYY-MM y rechaza meses futuros', () => {
    expect(GeneratePayrollDto.fromBody({ period: '2026-11' }).period).toBe('2026-11');
    expect(() => GeneratePayrollDto.fromBody({ period: '2026-13' })).toThrow(HttpError);
    expect(() => GeneratePayrollDto.fromBody({ period: '2099-01' })).toThrow(HttpError);
  });

  it('PayrollIdParamsDto valida UUID', () => {
    expect(PayrollIdParamsDto.fromParams({ id: PAYROLL_1 }).id).toBe(PAYROLL_1);
    expect(() => PayrollIdParamsDto.fromParams({ id: 'malo' })).toThrow(HttpError);
  });
});

describe('PayrollService (admin)', () => {
  it('generateForPeriod genera nuevas, actualiza PENDING y NO recalcula PAID', async () => {
    vi.mocked(payrollRepository.findActiveTrainersWithRates).mockResolvedValue([
      {
        userId: TRAINER_1,
        hourlyRate: new Prisma.Decimal(5000),
        perStudentRate: new Prisma.Decimal(10000),
      },
      {
        userId: TRAINER_2,
        hourlyRate: new Prisma.Decimal(4000),
        perStudentRate: new Prisma.Decimal(8000),
      },
      {
        userId: TRAINER_3,
        hourlyRate: new Prisma.Decimal(6000),
        perStudentRate: new Prisma.Decimal(12000),
      },
    ]);

    const paidExisting = makePayroll(TRAINER_1, PayrollStatus.PAID, 'p-paid');
    const pendingExisting = makePayroll(TRAINER_2, PayrollStatus.PENDING, 'p-pending');

    vi.mocked(payrollRepository.findByPeriod)
      .mockResolvedValueOnce([paidExisting, pendingExisting])
      .mockResolvedValueOnce([
        paidExisting,
        pendingExisting,
        makePayroll(TRAINER_3, PayrollStatus.PENDING, 'p-new'),
      ]);

    vi.mocked(payrollRepository.sumWorkedMinutes).mockResolvedValue(600);
    vi.mocked(payrollRepository.countActiveStudents).mockResolvedValue(2);
    vi.mocked(payrollRepository.upsertPendingPayroll).mockResolvedValue(pendingExisting);

    const res = await payrollService.generateForPeriod(ADMIN_ID, '2026-11');

    expect(res.period).toBe('2026-11');
    expect(res.skippedPaidCount).toBe(1);
    expect(res.updatedCount).toBe(1);
    expect(res.generatedCount).toBe(1);
    expect(res.items).toHaveLength(3);

    // TRAINER_1 (PAID) no debe haberse recalculado
    expect(payrollRepository.upsertPendingPayroll).toHaveBeenCalledTimes(2);
    expect(payrollRepository.upsertPendingPayroll).not.toHaveBeenCalledWith(
      TRAINER_1,
      expect.anything(),
      expect.anything(),
    );
    expect(auditRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ADMIN_ID,
        action: 'PAYROLL_GENERATED',
        entity: 'Payroll',
      }),
    );
  });

  it('payPayroll lanza 404 si la nómina no existe', async () => {
    vi.mocked(payrollRepository.findById).mockResolvedValue(null);

    await expect(payrollService.payPayroll(ADMIN_ID, PAYROLL_1)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('payPayroll lanza 409 si la nómina ya fue pagada', async () => {
    vi.mocked(payrollRepository.findById).mockResolvedValue(
      makePayroll(TRAINER_1, PayrollStatus.PAID),
    );

    await expect(payrollService.payPayroll(ADMIN_ID, PAYROLL_1)).rejects.toMatchObject({
      status: 409,
    });
    expect(payrollRepository.markPaid).not.toHaveBeenCalled();
  });

  it('payPayroll marca la nómina como pagada y devuelve el DTO', async () => {
    const pending = makePayroll(TRAINER_1, PayrollStatus.PENDING);
    const paid = makePayroll(TRAINER_1, PayrollStatus.PAID);
    vi.mocked(payrollRepository.findById).mockResolvedValue(pending);
    vi.mocked(payrollRepository.markPaid).mockResolvedValue(paid);

    const res = await payrollService.payPayroll(ADMIN_ID, PAYROLL_1);

    expect(res.status).toBe(PayrollStatus.PAID);
    expect(res.paidAt).toBe('2026-12-01T12:00:00.000Z');
    expect(payrollRepository.markPaid).toHaveBeenCalledWith(
      expect.objectContaining({ payroll: pending, actorId: ADMIN_ID }),
    );
  });
});
