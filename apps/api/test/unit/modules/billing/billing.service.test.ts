import { InvoiceStatus, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { msUntilNextUtcHour } from '../../../../src/jobs/billing.job.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';
import {
  billingService,
  computeMonthlyDueDate,
  formatBillingPeriod,
} from '../../../../src/modules/billing/billing.service.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findCurrentPrice: vi.fn(),
    findEligibleMembers: vi.fn(),
    createInvoicesIdempotent: vi.fn(),
    markOverdueInvoices: vi.fn(),
    findInvoicesByMember: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: {
    create: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_A = '22222222-2222-4222-8222-222222222222';
const MEMBER_B = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Helpers de facturación', () => {
  it('formatBillingPeriod devuelve YYYY-MM en UTC', () => {
    expect(formatBillingPeriod(new Date('2026-02-05T00:00:00.000Z'))).toBe('2026-02');
    expect(formatBillingPeriod(new Date('2026-12-15T00:00:00.000Z'))).toBe('2026-12');
  });

  it('computeMonthlyDueDate ajusta el día al último del mes cuando corresponde', () => {
    // Alta el 31 de enero → en febrero no bisiesto vence el 28
    expect(
      computeMonthlyDueDate(
        new Date('2026-01-31T00:00:00.000Z'),
        new Date('2026-02-10T00:00:00.000Z'),
      ),
    ).toEqual(new Date('2026-02-28T00:00:00.000Z'));

    // En febrero bisiesto (2028) vence el 29
    expect(
      computeMonthlyDueDate(
        new Date('2026-01-31T00:00:00.000Z'),
        new Date('2028-02-10T00:00:00.000Z'),
      ),
    ).toEqual(new Date('2028-02-29T00:00:00.000Z'));

    // En abril (30 días) vence el 30
    expect(
      computeMonthlyDueDate(
        new Date('2026-01-31T00:00:00.000Z'),
        new Date('2026-04-05T00:00:00.000Z'),
      ),
    ).toEqual(new Date('2026-04-30T00:00:00.000Z'));
  });

  it('msUntilNextUtcHour calcula correctamente el delay para el mismo día o el siguiente', () => {
    const before = new Date('2026-12-05T01:30:00.000Z');
    expect(msUntilNextUtcHour(3, before)).toBe(90 * 60 * 1000);

    const after = new Date('2026-12-05T05:00:00.000Z');
    expect(msUntilNextUtcHour(3, after)).toBe(22 * 60 * 60 * 1000);
  });
});

describe('BillingService.runDailyBillingJob', () => {
  it('lanza 409 si no hay precio de mensualidad vigente configurado', async () => {
    vi.mocked(billingRepository.findCurrentPrice).mockResolvedValue(null);

    await expect(
      billingService.runDailyBillingJob(new Date('2026-12-10T15:00:00.000Z')),
    ).rejects.toMatchObject({ status: 409 });
    expect(billingRepository.createInvoicesIdempotent).not.toHaveBeenCalled();
  });

  it('genera cuotas con el precio vigente, respeta idempotencia y marca vencidas', async () => {
    const price = new Prisma.Decimal(35000);
    vi.mocked(billingRepository.findCurrentPrice).mockResolvedValue({
      id: 'price-1',
      amount: price,
      validFrom: new Date('2026-12-01T00:00:00.000Z'),
      createdById: ADMIN_ID,
      createdAt: new Date(),
    });
    vi.mocked(billingRepository.findEligibleMembers).mockResolvedValue([
      { userId: MEMBER_A, membershipStartDate: new Date('2026-10-15T00:00:00.000Z') }, // vence el 15 → PENDING
      { userId: MEMBER_B, membershipStartDate: new Date('2026-10-05T00:00:00.000Z') }, // venció el 5 → OVERDUE
    ]);
    // Simulamos que uno ya tenía la cuota del mes y solo se insertó 1
    vi.mocked(billingRepository.createInvoicesIdempotent).mockResolvedValue(1);
    vi.mocked(billingRepository.markOverdueInvoices).mockResolvedValue(3);

    const result = await billingService.runDailyBillingJob(
      new Date('2026-12-10T18:45:00.000Z'),
      ADMIN_ID,
    );

    expect(result).toEqual({
      period: '2026-12',
      referenceDate: '2026-12-10',
      priceAmount: 35000,
      createdCount: 1,
      skippedCount: 1,
      markedOverdueCount: 3,
    });

    expect(billingRepository.createInvoicesIdempotent).toHaveBeenCalledWith([
      {
        memberId: MEMBER_A,
        period: '2026-12',
        amount: price,
        dueDate: new Date('2026-12-15T00:00:00.000Z'),
        status: InvoiceStatus.PENDING,
      },
      {
        memberId: MEMBER_B,
        period: '2026-12',
        amount: price,
        dueDate: new Date('2026-12-05T00:00:00.000Z'),
        status: InvoiceStatus.OVERDUE,
      },
    ]);

    expect(billingRepository.markOverdueInvoices).toHaveBeenCalledWith(
      new Date('2026-12-10T00:00:00.000Z'),
    );
    expect(auditRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ADMIN_ID,
        action: 'BILLING_JOB_EXECUTED',
        entity: 'Invoice',
      }),
    );
  });

  it('no registra AuditLog de admin cuando corre el scheduler automático (actorId = null)', async () => {
    vi.mocked(billingRepository.findCurrentPrice).mockResolvedValue({
      id: 'price-1',
      amount: new Prisma.Decimal(30000),
      validFrom: new Date('2026-11-01T00:00:00.000Z'),
      createdById: null,
      createdAt: new Date(),
    });
    vi.mocked(billingRepository.findEligibleMembers).mockResolvedValue([]);
    vi.mocked(billingRepository.createInvoicesIdempotent).mockResolvedValue(0);
    vi.mocked(billingRepository.markOverdueInvoices).mockResolvedValue(0);

    await billingService.runDailyBillingJob(new Date('2026-12-10T03:00:00.000Z'));

    expect(auditRepository.create).not.toHaveBeenCalled();
  });
});

describe('BillingService.listMemberInvoices', () => {
  it('devuelve las cuotas del alumno convertidas a DTO', async () => {
    vi.mocked(billingRepository.findInvoicesByMember).mockResolvedValue([
      {
        id: 'inv-1',
        memberId: MEMBER_A,
        period: '2026-12',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-12-15T00:00:00.000Z'),
        status: InvoiceStatus.PENDING,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const list = await billingService.listMemberInvoices(MEMBER_A);
    expect(list).toEqual([
      {
        id: 'inv-1',
        period: '2026-12',
        amount: 30000,
        dueDate: '2026-12-15',
        status: InvoiceStatus.PENDING,
        paidAt: null,
      },
    ]);
  });
});
