import { PaymentMethod } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  CreateManualPaymentDto,
  PaymentIdParamsDto,
  RefundPaymentDto,
} from '../../../../src/modules/billing/billing.dto.js';

const INV_1 = '11111111-1111-4111-8111-111111111111';
const INV_2 = '22222222-2222-4222-8222-222222222222';

describe('CreateManualPaymentDto', () => {
  it('acepta múltiples cuotas con método CASH o TRANSFER y normaliza notes', () => {
    const dto = CreateManualPaymentDto.fromBody({
      invoiceIds: [INV_1, INV_2],
      method: PaymentMethod.TRANSFER,
      notes: '  Comprobante #987  ',
    });

    expect(dto.invoiceIds).toEqual([INV_1, INV_2]);
    expect(dto.method).toBe(PaymentMethod.TRANSFER);
    expect(dto.notes).toBe('Comprobante #987');
  });

  it('acepta invoiceId único como alias', () => {
    const dto = CreateManualPaymentDto.fromBody({
      invoiceId: INV_1,
      method: PaymentMethod.CASH,
    });

    expect(dto.invoiceIds).toEqual([INV_1]);
    expect(dto.method).toBe(PaymentMethod.CASH);
    expect(dto.notes).toBeNull();
  });

  it('rechaza método MERCADOPAGO en pagos manuales', () => {
    expect(() =>
      CreateManualPaymentDto.fromBody({
        invoiceIds: [INV_1],
        method: PaymentMethod.MERCADOPAGO,
      }),
    ).toThrow(HttpError);
  });

  it('rechaza cuotas duplicadas y junta errores', () => {
    try {
      CreateManualPaymentDto.fromBody({
        invoiceIds: [INV_1, INV_1, 'malo'],
        method: 'CRYPTO',
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(3);
    }
  });
});

describe('PaymentIdParamsDto y RefundPaymentDto', () => {
  it('valida UUID de :id', () => {
    expect(PaymentIdParamsDto.fromParams({ id: INV_1 }).id).toBe(INV_1);
    expect(() => PaymentIdParamsDto.fromParams({ id: 'no-uuid' })).toThrow(HttpError);
  });

  it('acepta reason opcional o vacío en RefundPaymentDto', () => {
    expect(RefundPaymentDto.fromBody({}).reason).toBeNull();
    expect(RefundPaymentDto.fromBody({ reason: '  Pago duplicado  ' }).reason).toBe(
      'Pago duplicado',
    );
    expect(() => RefundPaymentDto.fromBody({ reason: 123 })).toThrow(HttpError);
  });
});
