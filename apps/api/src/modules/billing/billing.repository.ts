import {
  InvoiceStatus,
  NotificationChannel,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Role,
  UserStatus,
  type Invoice,
} from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { auditRepository } from '../audit/audit.repository.js';
import type { ManualPaymentMethod, PaymentWithInvoice } from './billing.dto.js';

export interface ActiveMemberBillingInfo {
  userId: string;
  membershipStartDate: Date;
}

export interface CreateInvoiceInput {
  memberId: string;
  period: string;
  amount: Prisma.Decimal;
  dueDate: Date;
  status: InvoiceStatus;
}

export class BillingRepository {
  /** Precio de mensualidad vigente para la fecha indicada (mayor validFrom <= date). */
  findCurrentPrice(referenceDate: Date) {
    return prisma.membershipPrice.findFirst({
      where: { validFrom: { lte: referenceDate } },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** Alumnos activos (sin eliminar) cuya membresía ya comenzó en o antes de la fecha indicada. */
  findEligibleMembers(referenceDate: Date): Promise<ActiveMemberBillingInfo[]> {
    return prisma.memberProfile.findMany({
      where: {
        membershipStartDate: { lte: referenceDate },
        user: {
          role: Role.MEMBER,
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
      },
      select: {
        userId: true,
        membershipStartDate: true,
      },
    });
  }

  /**
   * Crea cuotas en lote ignorando duplicados por la restricción única `(memberId, period)`.
   * Devuelve la cantidad efectivamente insertada.
   */
  async createInvoicesIdempotent(invoices: CreateInvoiceInput[]): Promise<number> {
    if (invoices.length === 0) return 0;
    const result = await prisma.invoice.createMany({
      data: invoices,
      skipDuplicates: true,
    });
    return result.count;
  }

  /** Marca como OVERDUE todas las cuotas PENDING cuya fecha de vencimiento ya pasó. */
  async markOverdueInvoices(referenceDate: Date): Promise<number> {
    const result = await prisma.invoice.updateMany({
      where: {
        status: InvoiceStatus.PENDING,
        dueDate: { lt: referenceDate },
      },
      data: {
        status: InvoiceStatus.OVERDUE,
      },
    });
    return result.count;
  }

  /** Lista todas las cuotas de un alumno (más recientes primero). */
  findInvoicesByMember(memberId: string): Promise<Invoice[]> {
    return prisma.invoice.findMany({
      where: { memberId },
      orderBy: [{ period: 'desc' }, { dueDate: 'desc' }],
    });
  }

  // ──────────────────── Pagos manuales y reintegros ────────────────────

  findInvoicesByIds(ids: string[]): Promise<Invoice[]> {
    return prisma.invoice.findMany({
      where: { id: { in: ids } },
    });
  }

  findPaymentById(id: string): Promise<PaymentWithInvoice | null> {
    return prisma.payment.findUnique({
      where: { id },
      include: {
        invoice: {
          select: { id: true, memberId: true, period: true, dueDate: true, status: true },
        },
      },
    });
  }

  /**
   * Registra en una única transacción el pago aprobado de una o varias cuotas,
   * marca las cuotas como PAID y guarda el registro en AuditLog.
   */
  recordManualPayments(params: {
    invoices: Invoice[];
    method: ManualPaymentMethod;
    notes: string | null;
    actorId: string;
    paidAt: Date;
  }): Promise<PaymentWithInvoice[]> {
    const { invoices, method, notes, actorId, paidAt } = params;

    return prisma.$transaction(async (tx) => {
      const created: PaymentWithInvoice[] = [];

      for (const invoice of invoices) {
        const updatedInvoice = await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: InvoiceStatus.PAID, paidAt },
          select: { id: true, memberId: true, period: true, dueDate: true, status: true },
        });

        const payment = await tx.payment.create({
          data: {
            invoiceId: invoice.id,
            method,
            status: PaymentStatus.APPROVED,
            amount: invoice.amount,
            registeredById: actorId,
            ...(notes ? { rawPayload: { notes } } : {}),
          },
        });

        await auditRepository.record(
          {
            actorId,
            action: 'MANUAL_PAYMENT_RECORDED',
            entity: 'Payment',
            entityId: payment.id,
            diff: {
              before: { invoiceStatus: invoice.status },
              after: {
                invoiceId: invoice.id,
                memberId: invoice.memberId,
                period: invoice.period,
                amount: invoice.amount.toNumber(),
                method,
                invoiceStatus: InvoiceStatus.PAID,
                ...(notes ? { notes } : {}),
              },
            },
          },
          tx,
        );

        created.push({ ...payment, invoice: updatedInvoice });
      }

      return created;
    });
  }

  /**
   * Reintegra un pago aprobado y revierte la cuota asociada a PENDING u OVERDUE
   * dentro de la misma transacción, con auditoría.
   */
  refundPayment(params: {
    payment: PaymentWithInvoice;
    newInvoiceStatus: InvoiceStatus;
    reason: string | null;
    actorId: string;
    refundedAt: Date;
  }): Promise<PaymentWithInvoice> {
    const { payment, newInvoiceStatus, reason, actorId, refundedAt } = params;
    const prevPayload =
      payment.rawPayload &&
      typeof payment.rawPayload === 'object' &&
      !Array.isArray(payment.rawPayload)
        ? (payment.rawPayload as Record<string, Prisma.InputJsonValue>)
        : {};

    return prisma.$transaction(async (tx) => {
      const updatedInvoice = await tx.invoice.update({
        where: { id: payment.invoiceId },
        data: { status: newInvoiceStatus, paidAt: null },
        select: { id: true, memberId: true, period: true, dueDate: true, status: true },
      });

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.REFUNDED,
          rawPayload: {
            ...prevPayload,
            refundedAt: refundedAt.toISOString(),
            ...(reason ? { refundReason: reason } : {}),
          },
        },
      });

      await auditRepository.record(
        {
          actorId,
          action: 'PAYMENT_REFUNDED',
          entity: 'Payment',
          entityId: payment.id,
          diff: {
            before: { status: payment.status, invoiceStatus: payment.invoice.status },
            after: {
              status: PaymentStatus.REFUNDED,
              invoiceStatus: newInvoiceStatus,
              ...(reason ? { reason } : {}),
            },
          },
        },
        tx,
      );

      return { ...updatedPayment, invoice: updatedInvoice };
    });
  }

  // ──────────────────── Estado de pagos y cuenta (#21) ────────────────────

  /** Lista alumnos (no eliminados) con sus cuotas y pagos para calcular el estado de pagos. */
  findMembersWithBilling(search?: string) {
    const words = search?.split(/\s+/).filter(Boolean) ?? [];
    return prisma.memberProfile.findMany({
      where: {
        user: {
          role: Role.MEMBER,
          deletedAt: null,
          ...(words.length > 0 && {
            AND: words.map((word) => ({
              OR: [
                { firstName: { contains: word, mode: 'insensitive' } },
                { lastName: { contains: word, mode: 'insensitive' } },
                { email: { contains: word, mode: 'insensitive' } },
              ],
            })),
          }),
        },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
          },
        },
        invoices: {
          orderBy: [{ period: 'desc' }, { dueDate: 'desc' }],
          include: {
            payments: {
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });
  }

  /** Obtiene un alumno específico con todas sus cuotas y pagos para su estado de cuenta. */
  findMemberAccountById(memberId: string) {
    return prisma.memberProfile.findFirst({
      where: {
        userId: memberId,
        user: { role: Role.MEMBER, deletedAt: null },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
          },
        },
        invoices: {
          orderBy: [{ period: 'desc' }, { dueDate: 'desc' }],
          include: {
            payments: {
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });
  }

  // ──────────────────── Checkout simulado y webhook (#19) ────────────────────

  findMemberInvoiceById(invoiceId: string, memberId: string): Promise<Invoice | null> {
    return prisma.invoice.findFirst({
      where: { id: invoiceId, memberId },
    });
  }

  createPendingCheckoutPayment(params: {
    invoiceId: string;
    amount: Prisma.Decimal;
    externalId: string;
  }) {
    return prisma.payment.create({
      data: {
        invoiceId: params.invoiceId,
        method: PaymentMethod.MERCADOPAGO,
        status: PaymentStatus.PENDING,
        amount: params.amount,
        externalId: params.externalId,
      },
    });
  }

  findPaymentByExternalId(externalId: string): Promise<PaymentWithInvoice | null> {
    return prisma.payment.findUnique({
      where: { externalId },
      include: {
        invoice: {
          select: { id: true, memberId: true, period: true, dueDate: true, status: true },
        },
      },
    });
  }

  /**
   * Confirma un pago simulado en una única transacción:
   * marca el pago como APPROVED, la cuota como PAID y crea la notificación PAYMENT_CONFIRMED
   * de forma idempotente (dedupeKey por cuota).
   */
  confirmCheckoutPayment(params: {
    payment: PaymentWithInvoice;
    rawPayload: Prisma.InputJsonValue;
    paidAt: Date;
  }): Promise<PaymentWithInvoice> {
    const { payment, rawPayload, paidAt } = params;
    const dedupeKey = `PAYMENT_CONFIRMED:${payment.invoiceId}`;

    return prisma.$transaction(async (tx) => {
      const updatedInvoice = await tx.invoice.update({
        where: { id: payment.invoiceId },
        data: { status: InvoiceStatus.PAID, paidAt },
        select: { id: true, memberId: true, period: true, dueDate: true, status: true },
      });

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.APPROVED, rawPayload },
      });

      await tx.notification.upsert({
        where: {
          userId_channel_dedupeKey: {
            userId: payment.invoice.memberId,
            channel: NotificationChannel.IN_APP,
            dedupeKey,
          },
        },
        update: {},
        create: {
          userId: payment.invoice.memberId,
          type: NotificationType.PAYMENT_CONFIRMED,
          channel: NotificationChannel.IN_APP,
          title: 'Pago confirmado',
          body: `Se confirmó el pago de tu cuota ${payment.invoice.period} por $${payment.amount.toNumber()}.`,
          dedupeKey,
        },
      });

      return { ...updatedPayment, invoice: updatedInvoice };
    });
  }

  rejectCheckoutPayment(params: {
    payment: PaymentWithInvoice;
    rawPayload: Prisma.InputJsonValue;
  }): Promise<PaymentWithInvoice> {
    return prisma.payment.update({
      where: { id: params.payment.id },
      data: {
        status: PaymentStatus.REJECTED,
        rawPayload: params.rawPayload,
      },
      include: {
        invoice: {
          select: { id: true, memberId: true, period: true, dueDate: true, status: true },
        },
      },
    });
  }
}

export type MemberWithBilling = NonNullable<
  Awaited<ReturnType<BillingRepository['findMemberAccountById']>>
>;

export const billingRepository = new BillingRepository();
