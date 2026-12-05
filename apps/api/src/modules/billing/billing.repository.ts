import { InvoiceStatus, Prisma, Role, UserStatus, type Invoice } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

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
}

export const billingRepository = new BillingRepository();
