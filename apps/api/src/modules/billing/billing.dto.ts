import {
  PaymentMethod,
  type Invoice,
  type InvoiceStatus,
  type Payment,
  type PaymentStatus,
  type UserStatus,
} from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isNonEmptyString, isOneOf, isUuid } from '../../lib/validators.js';
import { parseDateOnly } from '../progress/progress.dto.js';

const MANUAL_PAYMENT_METHODS = [PaymentMethod.CASH, PaymentMethod.TRANSFER] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];
const MAX_NOTES_LENGTH = 500;

export const MEMBER_PAYMENT_STATUSES = [
  'UP_TO_DATE',
  'DUE_SOON',
  'DEBT_ONE',
  'DEBT_TWO_OR_MORE',
] as const;
export type MemberPaymentStatus = (typeof MEMBER_PAYMENT_STATUSES)[number];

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

// ── Estado de pagos y estado de cuenta (#21) ──

/** Parámetro :id de /api/admin/members/:id/account */
export class MemberAccountParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): MemberAccountParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new MemberAccountParamsDto(params.id);
  }
}

/** GET /api/admin/members/payments-status?status=&search=&page=&pageSize= */
export class ListMembersPaymentStatusQueryDto {
  constructor(
    public readonly pagination: PaginationDto,
    public readonly status?: MemberPaymentStatus,
    public readonly search?: string,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListMembersPaymentStatusQueryDto {
    const errors: string[] = [];

    let status: MemberPaymentStatus | undefined;
    if (query.status !== undefined && query.status !== '') {
      if (isOneOf(query.status, MEMBER_PAYMENT_STATUSES)) {
        status = query.status;
      } else {
        errors.push(`status: debe ser uno de ${MEMBER_PAYMENT_STATUSES.join(', ')}`);
      }
    }

    let search: string | undefined;
    if (typeof query.search === 'string' && query.search.trim().length > 0) {
      search = query.search.trim();
    }

    let pagination: PaginationDto | undefined;
    try {
      pagination = PaginationDto.fromQuery(query);
    } catch (err) {
      if (err instanceof HttpError && Array.isArray(err.details)) {
        errors.push(...(err.details as string[]));
      } else {
        throw err;
      }
    }

    if (errors.length > 0 || !pagination) throw HttpError.validation(errors);
    return new ListMembersPaymentStatusQueryDto(pagination, status, search);
  }
}

export interface MemberPaymentSummary {
  paymentStatus: MemberPaymentStatus;
  overdueInvoicesCount: number;
  overdueAmount: number;
  pendingAmount: number;
  totalPaidAmount: number;
  balance: number;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | null;
  nextDueDate: string | null;
}

export class MemberPaymentStatusItemDto {
  constructor(
    public readonly memberId: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly email: string,
    public readonly status: MemberPaymentStatus,
    public readonly overdueInvoicesCount: number,
    public readonly overdueAmount: number,
    public readonly balance: number,
    public readonly lastPaymentAt: string | null,
    public readonly lastPaymentAmount: number | null,
    public readonly nextDueDate: string | null,
  ) {}
}

export class AccountPaymentResponseDto {
  constructor(
    public readonly id: string,
    public readonly invoiceId: string,
    public readonly period: string,
    public readonly method: PaymentMethod,
    public readonly status: PaymentStatus,
    public readonly amount: number,
    public readonly registeredById: string | null,
    public readonly createdAt: string,
  ) {}
}

export interface MemberAccountHeader {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  membershipStartDate: string;
}

export class MemberAccountResponseDto {
  constructor(
    public readonly member: MemberAccountHeader,
    public readonly summary: MemberPaymentSummary,
    public readonly invoices: InvoiceResponseDto[],
    public readonly payments: AccountPaymentResponseDto[],
  ) {}
}

// ── Checkout simulado y webhook (#19) ──

const WEBHOOK_STATUSES = ['approved', 'rejected'] as const;
export type SimulatedWebhookStatus = (typeof WEBHOOK_STATUSES)[number];

/** Parámetro :id de /api/billing/invoices/:id/checkout */
export class InvoiceIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): InvoiceIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new InvoiceIdParamsDto(params.id);
  }
}

/** POST /api/billing/webhooks/mercadopago */
export class PaymentWebhookDto {
  constructor(
    public readonly externalId: string,
    public readonly status: SimulatedWebhookStatus,
    public readonly rawPayload: Record<string, unknown>,
  ) {}

  static fromBody(body: any): PaymentWebhookDto {
    const errors: string[] = [];

    const rawId = body?.data?.id;
    const externalId = isNonEmptyString(rawId) ? rawId.trim() : '';
    if (!externalId) {
      errors.push('data.id: es obligatorio');
    }

    let status: SimulatedWebhookStatus = 'approved';
    if (body?.status !== undefined && body?.status !== null) {
      if (isOneOf(body.status, WEBHOOK_STATUSES)) {
        status = body.status;
      } else {
        errors.push(`status: debe ser ${WEBHOOK_STATUSES.join(' o ')}`);
      }
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new PaymentWebhookDto(externalId, status, body && typeof body === 'object' ? body : {});
  }
}

export class CheckoutResponseDto {
  constructor(
    public readonly paymentId: string,
    public readonly externalId: string,
    public readonly invoiceId: string,
    public readonly period: string,
    public readonly amount: number,
    public readonly status: PaymentStatus,
    public readonly checkoutUrl: string,
  ) {}
}

export class WebhookResultDto {
  constructor(
    public readonly paymentId: string,
    public readonly externalId: string,
    public readonly invoiceId: string,
    public readonly status: PaymentStatus,
    public readonly processed: boolean,
    public readonly duplicate: boolean,
  ) {}
}
