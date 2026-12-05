import { InvoiceStatus, PaymentStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { auditRepository } from '../audit/audit.repository.js';
import {
  BillingJobResultDto,
  CreateManualPaymentDto,
  InvoiceResponseDto,
  ManualPaymentBatchResponseDto,
  PaymentResponseDto,
  RefundPaymentDto,
} from './billing.dto.js';
import { billingRepository, type CreateInvoiceInput } from './billing.repository.js';

/** Normaliza una fecha a 00:00:00.000 UTC. */
export function startOfUtcDay(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Período YYYY-MM en UTC. */
export function formatBillingPeriod(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Calcula la fecha de vencimiento del mes de `referenceDate` usando el día de alta del alumno.
 * Si el mes actual tiene menos días (ej. alta día 31 en febrero), ajusta al último día del mes.
 */
export function computeMonthlyDueDate(membershipStartDate: Date, referenceDate: Date): Date {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const anchorDay = membershipStartDate.getUTCDate();
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(anchorDay, lastDayOfMonth);
  return new Date(Date.UTC(year, month, day));
}

export class BillingService {
  /**
   * Job diario de facturación:
   * 1. Genera la cuota del período actual para cada alumno activo que aún no la tenga,
   *    usando el precio vigente de `MembershipPrice` y el día de vencimiento según su alta.
   * 2. Marca como `OVERDUE` las cuotas `PENDING` cuya fecha de vencimiento sea anterior a hoy.
   */
  async runDailyBillingJob(
    referenceDateInput: Date = new Date(),
    actorId: string | null = null,
  ): Promise<BillingJobResultDto> {
    const referenceDate = startOfUtcDay(referenceDateInput);
    const period = formatBillingPeriod(referenceDate);

    const currentPrice = await billingRepository.findCurrentPrice(referenceDate);
    if (!currentPrice) {
      throw HttpError.conflict('No hay un precio de mensualidad vigente configurado');
    }

    const members = await billingRepository.findEligibleMembers(referenceDate);
    const toCreate: CreateInvoiceInput[] = members.map((member) => {
      const dueDate = computeMonthlyDueDate(member.membershipStartDate, referenceDate);
      return {
        memberId: member.userId,
        period,
        amount: currentPrice.amount,
        dueDate,
        status: dueDate < referenceDate ? InvoiceStatus.OVERDUE : InvoiceStatus.PENDING,
      };
    });

    const createdCount = await billingRepository.createInvoicesIdempotent(toCreate);
    const skippedCount = members.length - createdCount;
    const markedOverdueCount = await billingRepository.markOverdueInvoices(referenceDate);

    const result = new BillingJobResultDto(
      period,
      referenceDate.toISOString().slice(0, 10),
      currentPrice.amount.toNumber(),
      createdCount,
      skippedCount,
      markedOverdueCount,
    );

    if (actorId) {
      await auditRepository.create({
        actorId,
        action: 'BILLING_JOB_EXECUTED',
        entity: 'Invoice',
        diff: {
          period: result.period,
          referenceDate: result.referenceDate,
          priceAmount: result.priceAmount,
          createdCount: result.createdCount,
          skippedCount: result.skippedCount,
          markedOverdueCount: result.markedOverdueCount,
        },
      });
    }

    return result;
  }

  /** Lista las cuotas del alumno autenticado. */
  async listMemberInvoices(memberId: string): Promise<InvoiceResponseDto[]> {
    const invoices = await billingRepository.findInvoicesByMember(memberId);
    return invoices.map(InvoiceResponseDto.fromEntity);
  }

  // ──────────────────── Pagos manuales y reintegros ────────────────────

  /**
   * Registra pagos en efectivo o transferencia para una o varias cuotas en una operación atómica.
   */
  async recordManualPayment(
    actorId: string,
    dto: CreateManualPaymentDto,
  ): Promise<ManualPaymentBatchResponseDto> {
    const invoices = await billingRepository.findInvoicesByIds(dto.invoiceIds);
    if (invoices.length !== dto.invoiceIds.length) {
      throw HttpError.notFound('Una o más cuotas no existen');
    }

    const alreadyPaid = invoices.filter((inv) => inv.status === InvoiceStatus.PAID);
    if (alreadyPaid.length > 0) {
      throw HttpError.conflict('Una o más cuotas ya se encuentran pagadas');
    }

    const payments = await billingRepository.recordManualPayments({
      invoices,
      method: dto.method,
      notes: dto.notes,
      actorId,
      paidAt: new Date(),
    });

    const dtos = payments.map(PaymentResponseDto.fromEntity);
    const totalAmount = dtos.reduce((sum, p) => sum + p.amount, 0);
    return new ManualPaymentBatchResponseDto(dtos, totalAmount);
  }

  /**
   * Reintegra un pago aprobado y revierte la cuota a PENDING u OVERDUE según su fecha de vencimiento.
   */
  async refundPayment(
    actorId: string,
    paymentId: string,
    dto: RefundPaymentDto,
    now: Date = new Date(),
  ): Promise<PaymentResponseDto> {
    const payment = await billingRepository.findPaymentById(paymentId);
    if (!payment) throw HttpError.notFound('Pago no encontrado');
    if (payment.status !== PaymentStatus.APPROVED) {
      throw HttpError.conflict('Solo se pueden reintegrar pagos aprobados');
    }

    const today = startOfUtcDay(now);
    const newInvoiceStatus =
      payment.invoice.dueDate < today ? InvoiceStatus.OVERDUE : InvoiceStatus.PENDING;

    const updated = await billingRepository.refundPayment({
      payment,
      newInvoiceStatus,
      reason: dto.reason,
      actorId,
      refundedAt: now,
    });

    return PaymentResponseDto.fromEntity(updated);
  }
}

export const billingService = new BillingService();
