import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type { PaymentWithInvoice } from '../../../../src/modules/billing/billing.dto.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';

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

function bearer(role: Role = 'ADMIN', id = ADMIN_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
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

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/admin/payments/manual', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post('/api/admin/payments/manual');
    expect(res.status).toBe(401);
  });

  it.each(['MEMBER', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post('/api/admin/payments/manual')
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });

  it('con método MERCADOPAGO responde 400', async () => {
    const res = await request(app)
      .post('/api/admin/payments/manual')
      .set('Authorization', bearer())
      .send({ invoiceIds: [INV_1], method: 'MERCADOPAGO' });

    expect(res.status).toBe(400);
    expect(billingRepository.findInvoicesByIds).not.toHaveBeenCalled();
  });

  it('registra el pago de dos cuotas adeudadas y responde 201', async () => {
    vi.mocked(billingRepository.findInvoicesByIds).mockResolvedValue([
      {
        id: INV_1,
        memberId: MEMBER_ID,
        period: '2026-11',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-11-10T00:00:00.000Z'),
        status: InvoiceStatus.OVERDUE,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: INV_2,
        memberId: MEMBER_ID,
        period: '2026-12',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-12-10T00:00:00.000Z'),
        status: InvoiceStatus.PENDING,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    vi.mocked(billingRepository.recordManualPayments).mockResolvedValue([
      makePayment({ id: PAY_1, invoiceId: INV_1 }),
      makePayment({
        id: PAY_2,
        invoiceId: INV_2,
        invoice: {
          id: INV_2,
          memberId: MEMBER_ID,
          period: '2026-12',
          dueDate: new Date('2026-12-10T00:00:00.000Z'),
          status: InvoiceStatus.PAID,
        },
      }),
    ]);

    const res = await request(app)
      .post('/api/admin/payments/manual')
      .set('Authorization', bearer())
      .send({ invoiceIds: [INV_1, INV_2], method: 'CASH' });

    expect(res.status).toBe(201);
    expect(res.body.totalAmount).toBe(60000);
    expect(res.body.payments).toHaveLength(2);
    expect(res.body.payments[0]).toMatchObject({
      id: PAY_1,
      registeredById: ADMIN_ID,
      status: PaymentStatus.APPROVED,
      invoiceStatus: InvoiceStatus.PAID,
    });
  });

  it('si una cuota ya está pagada responde 409', async () => {
    vi.mocked(billingRepository.findInvoicesByIds).mockResolvedValue([
      {
        id: INV_1,
        memberId: MEMBER_ID,
        period: '2026-11',
        amount: new Prisma.Decimal(30000),
        dueDate: new Date('2026-11-10T00:00:00.000Z'),
        status: InvoiceStatus.PAID,
        paidAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const res = await request(app)
      .post('/api/admin/payments/manual')
      .set('Authorization', bearer())
      .send({ invoiceIds: [INV_1], method: 'CASH' });

    expect(res.status).toBe(409);
  });
});

describe('POST /api/admin/payments/:id/refund', () => {
  it('con id inválido responde 400', async () => {
    const res = await request(app)
      .post('/api/admin/payments/no-uuid/refund')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('si el pago no existe responde 404', async () => {
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/admin/payments/${PAY_1}/refund`)
      .set('Authorization', bearer());
    expect(res.status).toBe(404);
  });

  it('reintegra el pago aprobado y responde 200', async () => {
    const payment = makePayment();
    vi.mocked(billingRepository.findPaymentById).mockResolvedValue(payment);
    vi.mocked(billingRepository.refundPayment).mockResolvedValue(
      makePayment({
        status: PaymentStatus.REFUNDED,
        invoice: { ...payment.invoice, status: InvoiceStatus.OVERDUE },
      }),
    );

    const res = await request(app)
      .post(`/api/admin/payments/${PAY_1}/refund`)
      .set('Authorization', bearer())
      .send({ reason: 'Cobro duplicado' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: PAY_1,
      status: PaymentStatus.REFUNDED,
      invoiceStatus: InvoiceStatus.OVERDUE,
    });
  });
});
