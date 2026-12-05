import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreateManualPaymentDto,
  RefundPaymentDto,
  type PaymentWithInvoice,
} from '../../../../src/modules/billing/billing.dto.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';
import { billingService } from '../../../../src/modules/billing/billing.service.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findInvoicesByIds: vi.fn(),
    recordManualPayments: vi.fn(),
    findPaymentById: vi.fn(),
    refundPayment: vi.fn(),
  },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const INV_1 = '33333333-3333-4333-8333-333333333333';
const INV_2 = '44444444-4444-4444-8444-444444444444';
const PAY_1 = '55555555-5555-4555-8555-555555555555';
const PAY_2 = '66666666-6666-4666-8666-666666666666';

function makeInvoice(id: string, period: string, status: InvoiceStatus, amount = 30000) {
  return {
    id,
    memberId: MEMBER_ID,
    period,
    amount: new Prisma.Decimal(amount),
    dueDate: new Date(`${period}-10T00:00:00.000Z`),
    status,
    paidAt: status === InvoiceStatus.PAID ? new Date() : null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makePayment(overrides: Partial<PaymentWithInvoice> = {}): PaymentWithInvoice {
  return {
    id: PAY_1,
    invoiceId: INV_1,
    method: PaymentMethod.CASH,
    status: PaymentStatus.APPROVED,
    amount: new Prisma.Decimal(30000),
    externalId: null,
    rawPayload: null,
    registeredById: ADMIN_ID,
    createdAt: new Date('2026-12-05T18:00:00.000Z'),
    updatedAt: new Date('2026-12-05T18:00:00.000Z'),
    invoice: {
      id: INV_1,
      memberId: MEMBER_ID,
      period: '2026-11',
      dueDate: new Date('2026-11-10T00:00:00.000Z'),
      status: InvoiceStatus.PAID,
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('BillingService.recordManualPayment', () => {
  it('lanza 404 si alguna cuota no existe', async () => {
    vi.mocked(billingRepository.findInvoicesByIds).mockResolvedValue([
      makeInvoice(INV_1, '2026-11', InvoiceStatus.OVERDUE),
    ]);

    const dto = CreateManualPaymentDto.fromBody({
      invoiceIds: [INV_1, INV_2],
      method: PaymentMethod.CASH,
    });

    await expect(billingService.recordManualPayment(ADMIN_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(billingRepository.recordManualPayments).not.toHaveBeenCalled();
  });

  it('lanza 409 si alguna cuota ya está pagada', async () => {
    vi.mocked(billingRepository.findInvoicesByIds).mockResolvedValue([
      makeInvoice(INV_1, '2026-11', InvoiceStatus.OVERDUE),
      makeInvoice(INV_2, '2026-12', InvoiceStatus.PAID),
    ]);

    const dto = CreateManualPaymentDto.fromBody({
      invoiceIds: [INV_1, INV_2],
      method: PaymentMethod.CASH,
    });

    await expect(billingService.recordManualPayment(ADMIN_ID, dto)).rejects.toMatchObject({
      status: 409,
    });
    expect(billingRepository.recordManualPayments).not.toHaveBeenCalled();
  });

  it('registra el pago de múltiples cuotas y suma el total', async () => {
    const invoices = [
      makeInvoice(INV_1, '2026-11', InvoiceStatus.OVERDUE, 28000),
      makeInvoice(INV_2, '2026-12', InvoiceStatus.PENDING, 30000),
    ];
    vi.mocked(billingRepository.findInvoicesByIds).mockResolvedValue(invoices);
    vi.mocked(billingRepository.recordManualPayments).mockResolvedValue([
      makePayment({ id: PAY_1, invoiceId: INV_1, amount: new Prisma.Decimal(28000) }),
      makePayment({
        id: PAY_2,
        invoiceId: INV_2,
        amount: new Prisma.Decimal(30000),
        invoice: {
          id: INV_2,
          memberId: MEMBER_ID,
          period: '2026-12',
          dueDate: new Date('2026-12-10T00:00:00.000Z'),
          status: InvoiceStatus.PAID,
        },
      }),
    ]);

    const dto = CreateManualPaymentDto.fromBody({
      invoiceIds: [INV_1, INV_2],
      method: PaymentMethod.TRANSFER,
      notes: 'Transferencia recibida',
    });

    const result = await billingService.recordManualPayment(ADMIN_ID, dto);

    expect(result.payments).toHaveLength(2);
    expect(result.totalAmount).toBe(58000);
    expect(billingRepository.recordManualPayments).toHaveBeenCalledWith(
      expect.objectContaining({
        invoices,
        method: PaymentMethod.TRANSFER,
        notes: 'Transferencia recibida',
        actorId: ADMIN_ID,
      }),
    );
  });
});

describe('BillingService.refundPayment', () => {
  it('lanza 404 si el pago no existe', async () => {
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(null);

    await expect(
      billingService.refundPayment(ADMIN_ID, PAY_1, RefundPaymentDto.fromBody({})),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('lanza 409 si el pago ya fue reintegrado', async () => {
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(
      makePayment({ status: PaymentStatus.REFUNDED }),
    );

    await expect(
      billingService.refundPayment(ADMIN_ID, PAY_1, RefundPaymentDto.fromBody({})),
    ).rejects.toMatchObject({ status: 409 });
    expect(billingRepository.refundPayment).not.toHaveBeenCalled();
  });

  it('revierte a OVERDUE si la cuota ya venció', async () => {
    const payment = makePayment();
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(payment);
    vi.mocked(billingRepository.refundPayment).mockResolvedValue(
      makePayment({
        status: PaymentStatus.REFUNDED,
        invoice: { ...payment.invoice, status: InvoiceStatus.OVERDUE },
      }),
    );

    const res = await billingService.refundPayment(
      ADMIN_ID,
      PAY_1,
      RefundPaymentDto.fromBody({ reason: 'Error de cobro' }),
      new Date('2026-12-05T12:00:00.000Z'),
    );

    expect(res.status).toBe(PaymentStatus.REFUNDED);
    expect(res.invoiceStatus).toBe(InvoiceStatus.OVERDUE);
    expect(billingRepository.refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        newInvoiceStatus: InvoiceStatus.OVERDUE,
        reason: 'Error de cobro',
        actorId: ADMIN_ID,
      }),
    );
  });

  it('revierte a PENDING si la cuota aún no venció', async () => {
    const payment = makePayment({
      invoice: {
        id: INV_2,
        memberId: MEMBER_ID,
        period: '2026-12',
        dueDate: new Date('2026-12-20T00:00:00.000Z'),
        status: InvoiceStatus.PAID,
      },
    });
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(payment);
    vi.mocked(billingRepository.refundPayment).mockResolvedValue(
      makePayment({
        status: PaymentStatus.REFUNDED,
        invoice: { ...payment.invoice, status: InvoiceStatus.PENDING },
      }),
    );

    const res = await billingService.refundPayment(
      ADMIN_ID,
      PAY_1,
      RefundPaymentDto.fromBody({}),
      new Date('2026-12-05T12:00:00.000Z'),
    );

    expect(res.invoiceStatus).toBe(InvoiceStatus.PENDING);
    expect(billingRepository.refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({ newInvoiceStatus: InvoiceStatus.PENDING }),
    );
  });
});
