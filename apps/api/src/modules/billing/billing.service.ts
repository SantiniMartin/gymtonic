import crypto from 'node:crypto';
import { InvoiceStatus, NotificationType, PaymentStatus, type Prisma } from '@prisma/client';
import { BUSINESS_RULES } from '../../config/business-rules.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { auditRepository } from '../audit/audit.repository.js';
import { notificationService } from '../notifications/notifications.service.js';
import {
  AccountPaymentResponseDto,
  BillingJobResultDto,
  CheckoutResponseDto,
  CreateManualPaymentDto,
  InvoiceResponseDto,
  ListMembersPaymentStatusQueryDto,
  ManualPaymentBatchResponseDto,
  MemberAccountResponseDto,
  MemberPaymentStatusItemDto,
  PaymentResponseDto,
  PaymentWebhookDto,
  RefundPaymentDto,
  WebhookResultDto,
  type MemberPaymentStatus,
  type MemberPaymentSummary,
} from './billing.dto.js';
import {
  billingRepository,
  type CreateInvoiceInput,
  type MemberWithBilling,
} from './billing.repository.js';
import { verifyWebhookSignature } from './webhook-signature.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_SEVERITY: Record<MemberPaymentStatus, number> = {
  DEBT_TWO_OR_MORE: 0,
  DEBT_ONE: 1,
  DUE_SOON: 2,
  UP_TO_DATE: 3,
};

/** Calcula el resumen de estado de pagos y saldo de un alumno para la fecha de referencia. */
export function computeMemberPaymentSummary(
  invoices: MemberWithBilling['invoices'],
  todayInput: Date = new Date(),
): MemberPaymentSummary {
  const today = startOfUtcDay(todayInput);
  const dueSoonLimit = new Date(today.getTime() + BUSINESS_RULES.DUE_SOON_NOTICE_DAYS * DAY_MS);

  let overdueInvoicesCount = 0;
  let overdueAmount = 0;
  let pendingAmount = 0;
  let totalPaidAmount = 0;
  let nextDueDate: Date | null = null;

  let lastPaymentDate: Date | null = null;
  let lastPaymentAmount: number | null = null;

  for (const invoice of invoices) {
    const amount = invoice.amount.toNumber();

    if (invoice.status === InvoiceStatus.PAID) {
      totalPaidAmount += amount;
    } else if (invoice.status === InvoiceStatus.OVERDUE || invoice.dueDate < today) {
      overdueInvoicesCount += 1;
      overdueAmount += amount;
    } else {
      pendingAmount += amount;
      if (!nextDueDate || invoice.dueDate < nextDueDate) {
        nextDueDate = invoice.dueDate;
      }
    }

    for (const payment of invoice.payments) {
      if (payment.status !== PaymentStatus.APPROVED) continue;
      if (!lastPaymentDate || payment.createdAt > lastPaymentDate) {
        lastPaymentDate = payment.createdAt;
        lastPaymentAmount = payment.amount.toNumber();
      }
    }
  }

  let paymentStatus: MemberPaymentStatus;
  if (overdueInvoicesCount >= BUSINESS_RULES.ACCESS_DENIED_INVOICES) {
    paymentStatus = 'DEBT_TWO_OR_MORE';
  } else if (overdueInvoicesCount >= BUSINESS_RULES.DEBT_WARNING_INVOICES) {
    paymentStatus = 'DEBT_ONE';
  } else if (nextDueDate && nextDueDate <= dueSoonLimit) {
    paymentStatus = 'DUE_SOON';
  } else {
    paymentStatus = 'UP_TO_DATE';
  }

  return {
    paymentStatus,
    overdueInvoicesCount,
    overdueAmount,
    pendingAmount,
    totalPaidAmount,
    balance: overdueAmount + pendingAmount,
    lastPaymentAt: lastPaymentDate ? lastPaymentDate.toISOString() : null,
    lastPaymentAmount,
    nextDueDate: nextDueDate ? nextDueDate.toISOString().slice(0, 10) : null,
  };
}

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

    for (const payment of payments) {
      await notificationService.announce({
        userId: payment.invoice.memberId,
        type: NotificationType.PAYMENT_CONFIRMED,
        title: 'Pago confirmado',
        body: `Se registró el pago de tu cuota ${payment.invoice.period} por $${payment.amount.toNumber()}.`,
        dedupeKey: `PAYMENT_CONFIRMED:${payment.invoiceId}`,
        url: '/member/invoices',
      });
    }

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

  // ──────────────────── Estado de pagos y cuenta (#21) ────────────────────

  /** Listado paginado del estado de pagos de los alumnos con filtro por estado y búsqueda. */
  async listMembersPaymentStatus(
    query: ListMembersPaymentStatusQueryDto,
    now: Date = new Date(),
  ): Promise<PaginatedResponseDto<MemberPaymentStatusItemDto>> {
    const members = await billingRepository.findMembersWithBilling(query.search);

    const mapped = members.map((m) => {
      const summary = computeMemberPaymentSummary(m.invoices, now);
      return new MemberPaymentStatusItemDto(
        m.user.id,
        m.user.firstName,
        m.user.lastName,
        m.user.email,
        summary.paymentStatus,
        summary.overdueInvoicesCount,
        summary.overdueAmount,
        summary.balance,
        summary.lastPaymentAt,
        summary.lastPaymentAmount,
        summary.nextDueDate,
      );
    });

    const filtered = query.status ? mapped.filter((item) => item.status === query.status) : mapped;

    filtered.sort((a, b) => {
      const sev = STATUS_SEVERITY[a.status] - STATUS_SEVERITY[b.status];
      if (sev !== 0) return sev;
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
    });

    const { skip, pageSize, page } = query.pagination;
    const items = filtered.slice(skip, skip + pageSize);

    return {
      items,
      total: filtered.length,
      page,
      pageSize,
    };
  }

  /** Estado de cuenta individual de un alumno: resumen, cuotas, pagos y saldo. */
  async getMemberAccount(
    memberId: string,
    now: Date = new Date(),
  ): Promise<MemberAccountResponseDto> {
    const member = await billingRepository.findMemberAccountById(memberId);
    if (!member) throw HttpError.notFound('Alumno no encontrado');

    const summary = computeMemberPaymentSummary(member.invoices, now);
    const invoices = member.invoices.map(InvoiceResponseDto.fromEntity);

    const payments = member.invoices
      .flatMap((inv) =>
        inv.payments.map(
          (p) =>
            new AccountPaymentResponseDto(
              p.id,
              p.invoiceId,
              inv.period,
              p.method,
              p.status,
              p.amount.toNumber(),
              p.registeredById,
              p.createdAt.toISOString(),
            ),
        ),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return new MemberAccountResponseDto(
      {
        id: member.user.id,
        firstName: member.user.firstName,
        lastName: member.user.lastName,
        email: member.user.email,
        phone: member.user.phone,
        status: member.user.status,
        membershipStartDate: member.membershipStartDate.toISOString().slice(0, 10),
      },
      summary,
      invoices,
      payments,
    );
  }

  // ──────────────────── Checkout simulado y webhook (#19) ────────────────────

  /**
   * Genera un checkout simulado para una cuota del alumno (sin pasarela externa real)
   * y crea un Payment PENDING con `externalId` único para confirmar vía webhook.
   */
  async createCheckout(memberId: string, invoiceId: string): Promise<CheckoutResponseDto> {
    const invoice = await billingRepository.findMemberInvoiceById(invoiceId, memberId);
    if (!invoice) throw HttpError.notFound('Cuota no encontrada');
    if (invoice.status === InvoiceStatus.PAID) {
      throw HttpError.conflict('La cuota ya se encuentra pagada');
    }

    const externalId = `sim-pay-${crypto.randomUUID()}`;
    const payment = await billingRepository.createPendingCheckoutPayment({
      invoiceId: invoice.id,
      amount: invoice.amount,
      externalId,
    });

    const checkoutUrl = `${env.WEB_BASE_URL}/billing/checkout?externalId=${encodeURIComponent(externalId)}&invoiceId=${encodeURIComponent(invoice.id)}`;

    return new CheckoutResponseDto(
      payment.id,
      externalId,
      invoice.id,
      invoice.period,
      invoice.amount.toNumber(),
      payment.status,
      checkoutUrl,
    );
  }

  /**
   * Procesa el webhook de confirmación de pago:
   * - Verifica la firma HMAC-SHA256 (`x-signature` + `x-request-id`), lanzando 401 si es inválida.
   * - Busca el pago real en la base por `externalId` (no confía en montos del payload).
   * - Es idempotente: un webhook repetido sobre un pago ya procesado no duplica pagos ni notificaciones.
   */
  async processPaymentWebhook(
    dto: PaymentWebhookDto,
    headers: { xSignature?: string; xRequestId?: string },
    now: Date = new Date(),
  ): Promise<WebhookResultDto> {
    const validSignature = verifyWebhookSignature({
      xSignature: headers.xSignature,
      xRequestId: headers.xRequestId,
      dataId: dto.externalId,
      secret: env.MP_WEBHOOK_SECRET,
    });

    if (!validSignature) {
      throw HttpError.unauthorized('Firma de webhook inválida');
    }

    const payment = await billingRepository.findPaymentByExternalId(dto.externalId);
    if (!payment) throw HttpError.notFound('Pago no encontrado');

    const targetStatus =
      dto.status === 'approved' ? PaymentStatus.APPROVED : PaymentStatus.REJECTED;

    // Idempotencia: si el pago ya fue aprobado (o ya tiene ese estado final), no se reprocesa.
    if (payment.status === PaymentStatus.APPROVED || payment.status === targetStatus) {
      return new WebhookResultDto(
        payment.id,
        dto.externalId,
        payment.invoiceId,
        payment.status,
        false,
        true,
      );
    }

    const updated =
      targetStatus === PaymentStatus.APPROVED
        ? await billingRepository.confirmCheckoutPayment({
            payment,
            rawPayload: dto.rawPayload as Prisma.InputJsonValue,
            paidAt: now,
          })
        : await billingRepository.rejectCheckoutPayment({
            payment,
            rawPayload: dto.rawPayload as Prisma.InputJsonValue,
          });

    if (targetStatus === PaymentStatus.APPROVED) {
      await notificationService.announce({
        userId: updated.invoice.memberId,
        type: NotificationType.PAYMENT_CONFIRMED,
        title: 'Pago confirmado',
        body: `Se confirmó el pago de tu cuota ${updated.invoice.period} por $${updated.amount.toNumber()}.`,
        dedupeKey: `PAYMENT_CONFIRMED:${updated.invoiceId}`,
        url: '/member/invoices',
      });
    }

    return new WebhookResultDto(
      updated.id,
      dto.externalId,
      updated.invoiceId,
      updated.status,
      true,
      false,
    );
  }
}

export const billingService = new BillingService();
