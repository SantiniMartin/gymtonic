import type { Invoice, InvoiceStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { parseDateOnly } from '../progress/progress.dto.js';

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
