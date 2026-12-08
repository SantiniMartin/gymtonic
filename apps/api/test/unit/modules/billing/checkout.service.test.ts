import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../../../src/config/env.js';
import {
  PaymentWebhookDto,
  type PaymentWithInvoice,
} from '../../../../src/modules/billing/billing.dto.js';
import { billingRepository } from '../../../../src/modules/billing/billing.repository.js';
import { billingService } from '../../../../src/modules/billing/billing.service.js';
import {
  buildWebhookSignature,
  verifyWebhookSignature,
} from '../../../../src/modules/billing/webhook-signature.js';

vi.mock('../../../../src/modules/billing/billing.repository.js', () => ({
  billingRepository: {
    findMemberInvoiceById: vi.fn(),
    createPendingCheckoutPayment: vi.fn(),
    findPaymentByExternalId: vi.fn(),
    confirmCheckoutPayment: vi.fn(),
    rejectCheckoutPayment: vi.fn(),
  },
}));

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const INVOICE_ID = '22222222-2222-4222-8222-222222222222';
const PAYMENT_ID = '33333333-3333-4333-8333-333333333333';
const EXTERNAL_ID = 'sim-pay-abc123';

function makePayment(status: PaymentStatus = PaymentStatus.PENDING): PaymentWithInvoice {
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('verifyWebhookSignature', () => {
  it('acepta una firma HMAC válida y rechaza firmas alteradas o ausentes', () => {
    const sig = buildWebhookSignature({
      dataId: EXTERNAL_ID,
      requestId: 'req-1',
      timestamp: '1700000000',
      secret: 'mi-secreto-test',
    });

    expect(
      verifyWebhookSignature({
        xSignature: sig,
        xRequestId: 'req-1',
        dataId: EXTERNAL_ID,
        secret: 'mi-secreto-test',
      }),
    ).toBe(true);

    expect(
      verifyWebhookSignature({
        xSignature: sig,
        xRequestId: 'req-1',
        dataId: 'otro-id',
        secret: 'mi-secreto-test',
      }),
    ).toBe(false);

    expect(
      verifyWebhookSignature({
        xSignature: 'ts=1700000000,v1=deadbeef',
        xRequestId: 'req-1',
        dataId: EXTERNAL_ID,
        secret: 'mi-secreto-test',
      }),
    ).toBe(false);

    expect(
      verifyWebhookSignature({
        xSignature: undefined,
        xRequestId: 'req-1',
        dataId: EXTERNAL_ID,
        secret: 'mi-secreto-test',
      }),
    ).toBe(false);
  });
});

describe('BillingService.createCheckout', () => {
  it('lanza 404 si la cuota no existe o es de otro alumno', async () => {
    vi.mocked(billingRepository.findMemberInvoiceById).mockResolvedValue(null);

    await expect(billingService.createCheckout(MEMBER_ID, INVOICE_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('lanza 409 si la cuota ya está pagada', async () => {
    vi.mocked(billingRepository.findMemberInvoiceById).mockResolvedValue({
      id: INVOICE_ID,
      memberId: MEMBER_ID,
      period: '2026-12',
      amount: new Prisma.Decimal(30000),
      dueDate: new Date('2026-12-15T00:00:00.000Z'),
      status: InvoiceStatus.PAID,
      paidAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(billingService.createCheckout(MEMBER_ID, INVOICE_ID)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('crea un pago PENDING simulado y devuelve la URL de checkout', async () => {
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

    const res = await billingService.createCheckout(MEMBER_ID, INVOICE_ID);

    expect(res.paymentId).toBe(PAYMENT_ID);
    expect(res.externalId).toMatch(/^sim-pay-/);
    expect(res.status).toBe(PaymentStatus.PENDING);
    expect(res.checkoutUrl).toContain('/billing/checkout?');
  });
});

describe('BillingService.processPaymentWebhook', () => {
  it('lanza 401 con firma inválida', async () => {
    const dto = PaymentWebhookDto.fromBody({ data: { id: EXTERNAL_ID }, status: 'approved' });

    await expect(
      billingService.processPaymentWebhook(dto, {
        xSignature: 'ts=123,v1=0000',
        xRequestId: 'req-1',
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(billingRepository.findPaymentByExternalId).not.toHaveBeenCalled();
  });

  it('confirma el pago y la cuota cuando la firma es válida', async () => {
    const sig = buildWebhookSignature({
      dataId: EXTERNAL_ID,
      requestId: 'req-1',
      timestamp: '1700000000',
      secret: env.MP_WEBHOOK_SECRET,
    });
    vi.mocked(billingRepository.findPaymentByExternalId).mockResolvedValue(
      makePayment(PaymentStatus.PENDING),
    );
    vi.mocked(billingRepository.confirmCheckoutPayment).mockResolvedValue(
      makePayment(PaymentStatus.APPROVED),
    );

    const dto = PaymentWebhookDto.fromBody({ data: { id: EXTERNAL_ID }, status: 'approved' });
    const res = await billingService.processPaymentWebhook(dto, {
      xSignature: sig,
      xRequestId: 'req-1',
    });

    expect(res).toEqual({
      paymentId: PAYMENT_ID,
      externalId: EXTERNAL_ID,
      invoiceId: INVOICE_ID,
      status: PaymentStatus.APPROVED,
      processed: true,
      duplicate: false,
    });
    expect(billingRepository.confirmCheckoutPayment).toHaveBeenCalledTimes(1);
  });

  it('es idempotente cuando llega un webhook repetido sobre un pago ya aprobado', async () => {
    const sig = buildWebhookSignature({
      dataId: EXTERNAL_ID,
      requestId: 'req-2',
      timestamp: '1700000005',
      secret: env.MP_WEBHOOK_SECRET,
    });
    vi.mocked(billingRepository.findPaymentByExternalId).mockResolvedValue(
      makePayment(PaymentStatus.APPROVED),
    );

    const dto = PaymentWebhookDto.fromBody({ data: { id: EXTERNAL_ID }, status: 'approved' });
    const res = await billingService.processPaymentWebhook(dto, {
      xSignature: sig,
      xRequestId: 'req-2',
    });

    expect(res).toMatchObject({
      status: PaymentStatus.APPROVED,
      processed: false,
      duplicate: true,
    });
    expect(billingRepository.confirmCheckoutPayment).not.toHaveBeenCalled();
  });

  it('marca el pago como REJECTED cuando el webhook informa rechazo', async () => {
    const sig = buildWebhookSignature({
      dataId: EXTERNAL_ID,
      requestId: 'req-3',
      timestamp: '1700000010',
      secret: env.MP_WEBHOOK_SECRET,
    });
    vi.mocked(billingRepository.findPaymentByExternalId).mockResolvedValue(
      makePayment(PaymentStatus.PENDING),
    );
    vi.mocked(billingRepository.rejectCheckoutPayment).mockResolvedValue(
      makePayment(PaymentStatus.REJECTED),
    );

    const dto = PaymentWebhookDto.fromBody({ data: { id: EXTERNAL_ID }, status: 'rejected' });
    const res = await billingService.processPaymentWebhook(dto, {
      xSignature: sig,
      xRequestId: 'req-3',
    });

    expect(res.status).toBe(PaymentStatus.REJECTED);
    expect(res.processed).toBe(true);
    expect(billingRepository.rejectCheckoutPayment).toHaveBeenCalledTimes(1);
  });
});
