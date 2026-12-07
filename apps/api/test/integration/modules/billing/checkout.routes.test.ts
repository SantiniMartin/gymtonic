import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { env } from '../../../../src/config/env.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';
import type { PaymentWithInvoice } from '../../../../src/modules/billing/billing.dto.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';
import { buildWebhookSignature } from '../../../../src/modules/billing/webhook-signature.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findMemberInvoiceById: vi.fn(),
    createPendingCheckoutPayment: vi.fn(),
    findPaymentByExternalId: vi.fn(),
    confirmCheckoutPayment: vi.fn(),
    rejectCheckoutPayment: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
  },
}));

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const INVOICE_ID = '22222222-2222-4222-8222-222222222222';
const PAYMENT_ID = '33333333-3333-4333-8333-333333333333';
const EXTERNAL_ID = 'sim-pay-001';

function bearer(role: Role = 'MEMBER', id = MEMBER_ID): string {
  return `Bearer ${signAccessToken({ id, role })}`;
}

function makePayment(status: PaymentStatus): PaymentWithInvoice {
  return {
    id: PAYMENT_ID,
    invoiceId: INVOICE_ID,
    method: PaymentMethod.MERCADOPAGO,
    status,
    amount: new Prisma.Decimal(30000),
    externalId: EXTERNAL_ID,
    rawPayload: null,
    registeredById: null,
    createdAt: new Date('2026-12-07T06:00:00.000Z'),
    updatedAt: new Date('2026-12-07T06:00:00.000Z'),
    invoice: {
      id: INVOICE_ID,
      memberId: MEMBER_ID,
      period: '2026-12',
      dueDate: new Date('2026-12-15T00:00:00.000Z'),
      status: status === PaymentStatus.APPROVED ? InvoiceStatus.PAID : InvoiceStatus.PENDING,
    },
  };
}

const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
    onboardingCompleted: true,
  });
});

describe('POST /api/billing/invoices/:id/checkout', () => {
  it('sin token responde 401', async () => {
    const res = await request(app).post(`/api/billing/invoices/${INVOICE_ID}/checkout`);
    expect(res.status).toBe(401);
  });

  it.each(['ADMIN', 'TRAINER'] as const)('con rol %s responde 403', async (role) => {
    const res = await request(app)
      .post(`/api/billing/invoices/${INVOICE_ID}/checkout`)
      .set('Authorization', bearer(role));
    expect(res.status).toBe(403);
  });

  it('con UUID inválido responde 400', async () => {
    const res = await request(app)
      .post('/api/billing/invoices/no-uuid/checkout')
      .set('Authorization', bearer());
    expect(res.status).toBe(400);
  });

  it('crea el checkout simulado y responde 201', async () => {
    vi.mocked(billingRepository.findMemberInvoiceById).mockResolvedValue({
      id: INVOICE_ID,
      memberId: MEMBER_ID,
      period: '2026-12',
      amount: new Prisma.Decimal(30000),
      dueDate: new Date('2026-12-15T00:00:00.000Z'),
      status: InvoiceStatus.PENDING,
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(billingRepository.createPendingCheckoutPayment).mockResolvedValue({
      id: PAYMENT_ID,
      invoiceId: INVOICE_ID,
      method: PaymentMethod.MERCADOPAGO,
      status: PaymentStatus.PENDING,
      amount: new Prisma.Decimal(30000),
      externalId: EXTERNAL_ID,
      rawPayload: null,
      registeredById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post(`/api/billing/invoices/${INVOICE_ID}/checkout`)
      .set('Authorization', bearer());

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      paymentId: PAYMENT_ID,
      invoiceId: INVOICE_ID,
      amount: 30000,
      status: PaymentStatus.PENDING,
    });
    expect(res.body.checkoutUrl).toContain('/billing/checkout?');
  });
});

describe('POST /api/billing/webhooks/mercadopago', () => {
  it('con firma inválida o faltante responde 401', async () => {
    const res = await request(app)
      .post('/api/billing/webhooks/mercadopago')
      .set('x-request-id', 'req-1')
      .set('x-signature', 'ts=123,v1=invalida')
      .send({ data: { id: EXTERNAL_ID }, status: 'approved' });

    expect(res.status).toBe(401);
    expect(billingRepository.confirmCheckoutPayment).not.toHaveBeenCalled();
  });

  it('confirma el pago con firma HMAC válida y evita duplicados si se repite el webhook', async () => {
    const signature = buildWebhookSignature({
      dataId: EXTERNAL_ID,
      requestId: 'req-100',
      timestamp: '1700000100',
      secret: env.MP_WEBHOOK_SECRET,
    });

    vi.mocked(billingRepository.findPaymentByExternalId)
      .mockResolvedValueOnce(makePayment(PaymentStatus.PENDING))
      .mockResolvedValueOnce(makePayment(PaymentStatus.APPROVED));
    vi.mocked(billingRepository.confirmCheckoutPayment).mockResolvedValue(
      makePayment(PaymentStatus.APPROVED),
    );

    const first = await request(app)
      .post('/api/billing/webhooks/mercadopago')
      .set('x-request-id', 'req-100')
      .set('x-signature', signature)
      .send({ data: { id: EXTERNAL_ID }, status: 'approved' });

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      paymentId: PAYMENT_ID,
      status: PaymentStatus.APPROVED,
      processed: true,
      duplicate: false,
    });

    const second = await request(app)
      .post('/api/billing/webhooks/mercadopago')
      .set('x-request-id', 'req-100')
      .set('x-signature', signature)
      .send({ data: { id: EXTERNAL_ID }, status: 'approved' });

    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({
      paymentId: PAYMENT_ID,
      status: PaymentStatus.APPROVED,
      processed: false,
      duplicate: true,
    });
    expect(billingRepository.confirmCheckoutPayment).toHaveBeenCalledTimes(1);
  });
});
