import {
  PaymentMethod,
  type Invoice,
  type InvoiceStatus,
  type Payment,
  type PaymentStatus,
} from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { isOneOf, isUuid } from '../../lib/validators.js';
import { parseDateOnly } from '../progress/progress.dto.js';

const MANUAL_PAYMENT_METHODS = [PaymentMethod.CASH, PaymentMethod.TRANSFER] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];
const MAX_NOTES_LENGTH = 500;

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** POST /api/admin/billing/jobs/run (body opcional con fecha de referencia YYYY-MM-DD) */
export class RunBillingJobDto {
  constructor(public readonly referenceDate?: Date) {}

  static fromBody(body: any): RunBillingJobDto {
    if (body?.date === undefined || body?.date === null || body?.date === '') {
      return new RunBillingJobDto(undefined);
    }

    const parsed = parseDateOnly(body.date);
    if (!parsed) throw HttpError.validation(['date: formato YYYY-MM-DD']);
    return new RunBillingJobDto(parsed);
  }
}

export class InvoiceResponseDto {
  constructor(
    public readonly id: string,
    public readonly period: string,
    public readonly amount: number,
    public readonly dueDate: string,
    public readonly status: InvoiceStatus,
    public readonly paidAt: string | null,
  ) {}

  static fromEntity(invoice: Invoice): InvoiceResponseDto {
    return new InvoiceResponseDto(
      invoice.id,
      invoice.period,
      invoice.amount.toNumber(),
      dateOnly(invoice.dueDate),
      invoice.status,
      invoice.paidAt ? invoice.paidAt.toISOString() : null,
    );
  }
}

export class BillingJobResultDto {
  constructor(
    public readonly period: string,
    public readonly referenceDate: string,
    public readonly priceAmount: number,
    public readonly createdCount: number,
    public readonly skippedCount: number,
    public readonly markedOverdueCount: number,
  ) {}
}

// ── Pagos manuales y reintegros (#20) ──

/** Parámetro :id de /api/admin/payments/:id/refund */
export class PaymentIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): PaymentIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new PaymentIdParamsDto(params.id);
  }
}

/** POST /api/admin/payments/manual */
export class CreateManualPaymentDto {
  constructor(
    public readonly invoiceIds: string[],
    public readonly method: ManualPaymentMethod,
    public readonly notes: string | null,
  ) {}

  static fromBody(body: any): CreateManualPaymentDto {
    const errors: string[] = [];

    const rawIds =
      body?.invoiceIds !== undefined
        ? body.invoiceIds
        : body?.invoiceId !== undefined
          ? [body.invoiceId]
          : undefined;

    const invoiceIds: string[] = [];
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      errors.push('invoiceIds: debe incluir al menos un UUID de cuota');
    } else {
      const seen = new Set<string>();
      rawIds.forEach((id, idx) => {
        if (!isUuid(id)) {
          errors.push(`invoiceIds[${idx}]: debe ser un UUID válido`);
        } else if (seen.has(id)) {
          errors.push(`invoiceIds[${idx}]: cuota duplicada`);
        } else {
          seen.add(id);
          invoiceIds.push(id);
        }
      });
    }

    const method = body?.method;
    if (!isOneOf(method, MANUAL_PAYMENT_METHODS)) {
      errors.push('method: debe ser CASH o TRANSFER');
    }

    let notes: string | null = null;
    if (body?.notes !== undefined && body?.notes !== null) {
      if (typeof body.notes !== 'string') {
        errors.push('notes: debe ser texto');
      } else {
        const trimmed = body.notes.trim();
        if (trimmed.length > MAX_NOTES_LENGTH) {
          errors.push(`notes: máximo ${MAX_NOTES_LENGTH} caracteres`);
        } else if (trimmed.length > 0) {
          notes = trimmed;
        }
      }
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreateManualPaymentDto(invoiceIds, method as ManualPaymentMethod, notes);
  }
}

/** POST /api/admin/payments/:id/refund */
export class RefundPaymentDto {
  constructor(public readonly reason: string | null) {}

  static fromBody(body: any): RefundPaymentDto {
    if (body?.reason === undefined || body?.reason === null) {
      return new RefundPaymentDto(null);
    }
    if (typeof body.reason !== 'string') {
      throw HttpError.validation(['reason: debe ser texto']);
    }
    const trimmed = body.reason.trim();
    if (trimmed.length > MAX_NOTES_LENGTH) {
      throw HttpError.validation([`reason: máximo ${MAX_NOTES_LENGTH} caracteres`]);
    }
    return new RefundPaymentDto(trimmed.length > 0 ? trimmed : null);
  }
}

export type PaymentWithInvoice = Payment & {
  invoice: Pick<Invoice, 'id' | 'memberId' | 'period' | 'dueDate' | 'status'>;
};

export class PaymentResponseDto {
  constructor(
    public readonly id: string,
    public readonly invoiceId: string,
    public readonly memberId: string,
    public readonly period: string,
    public readonly method: PaymentMethod,
    public readonly status: PaymentStatus,
    public readonly amount: number,
    public readonly registeredById: string | null,
    public readonly invoiceStatus: InvoiceStatus,
    public readonly createdAt: string,
  ) {}

  static fromEntity(payment: PaymentWithInvoice): PaymentResponseDto {
    return new PaymentResponseDto(
      payment.id,
      payment.invoiceId,
      payment.invoice.memberId,
      payment.invoice.period,
      payment.method,
      payment.status,
      payment.amount.toNumber(),
      payment.registeredById,
      payment.invoice.status,
      payment.createdAt.toISOString(),
    );
  }
}

export class ManualPaymentBatchResponseDto {
  constructor(
    public readonly payments: PaymentResponseDto[],
    public readonly totalAmount: number,
  ) {}
}
