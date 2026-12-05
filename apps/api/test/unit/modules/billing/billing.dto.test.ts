import { InvoiceStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  InvoiceResponseDto,
  RunBillingJobDto,
} from '../../../../src/modules/billing/billing.dto.js';

describe('RunBillingJobDto', () => {
  it('acepta body vacío (usa fecha actual por defecto)', () => {
    const dto = RunBillingJobDto.fromBody({});
    expect(dto.referenceDate).toBeUndefined();
  });

  it('parsea una fecha YYYY-MM-DD válida', () => {
    const dto = RunBillingJobDto.fromBody({ date: '2026-12-15' });
    expect(dto.referenceDate).toEqual(new Date('2026-12-15T00:00:00.000Z'));
  });

  it('rechaza una fecha con formato inválido', () => {
    expect(() => RunBillingJobDto.fromBody({ date: '15/12/2026' })).toThrow(HttpError);
  });
});

describe('InvoiceResponseDto', () => {
  it('convierte Decimal y fechas correctamente', () => {
    const dto = InvoiceResponseDto.fromEntity({
      id: 'inv-1',
      memberId: 'mem-1',
      period: '2026-12',
      amount: { toNumber: () => 35000 } as never,
      dueDate: new Date('2026-12-10T00:00:00.000Z'),
      status: InvoiceStatus.PAID,
      paidAt: new Date('2026-12-05T14:30:00.000Z'),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    expect(dto).toEqual({
      id: 'inv-1',
      period: '2026-12',
      amount: 35000,
      dueDate: '2026-12-10',
      status: InvoiceStatus.PAID,
      paidAt: '2026-12-05T14:30:00.000Z',
    });
  });
});
