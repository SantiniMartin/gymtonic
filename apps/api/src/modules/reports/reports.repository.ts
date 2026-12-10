import { PaymentStatus, Role, type Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

const incomePaymentSelect = {
  id: true,
  amount: true,
  method: true,
  externalId: true,
  createdAt: true,
  invoice: {
    select: {
      period: true,
      dueDate: true,
      member: {
        select: {
          user: {
            select: { firstName: true, lastName: true, email: true },
          },
        },
      },
    },
  },
  registeredBy: {
    select: { firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.PaymentSelect;

export type IncomePaymentRow = Prisma.PaymentGetPayload<{
  select: typeof incomePaymentSelect;
}>;

const memberBillingSelect = {
  userId: true,
  membershipStartDate: true,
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
} satisfies Prisma.MemberProfileSelect;

export type ReportMemberBillingRow = Prisma.MemberProfileGetPayload<{
  select: typeof memberBillingSelect;
}>;

const payrollReportSelect = {
  id: true,
  period: true,
  hoursWorked: true,
  studentsCount: true,
  hoursAmount: true,
  studentsAmount: true,
  total: true,
  status: true,
  paidAt: true,
  trainer: {
    select: {
      user: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  },
} satisfies Prisma.PayrollSelect;

export type PayrollReportRow = Prisma.PayrollGetPayload<{
  select: typeof payrollReportSelect;
}>;

const accessReportSelect = {
  id: true,
  scannedAt: true,
  result: true,
  reason: true,
  unpaidInvoices: true,
  member: {
    select: {
      user: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  },
} satisfies Prisma.AccessLogSelect;

export type AccessReportRow = Prisma.AccessLogGetPayload<{
  select: typeof accessReportSelect;
}>;

export class ReportRepository {
  /** Lote de pagos aprobados dentro del rango [from, toExclusive), ordenados cronológicamente. */
  findApprovedPaymentsBatch(params: {
    from: Date;
    toExclusive: Date;
    skip: number;
    take: number;
  }): Promise<IncomePaymentRow[]> {
    return prisma.payment.findMany({
      where: {
        status: PaymentStatus.APPROVED,
        createdAt: { gte: params.from, lt: params.toExclusive },
      },
      select: incomePaymentSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: params.skip,
      take: params.take,
    });
  }

  /** Alumnos no eliminados con sus cuotas y pagos para calcular el estado de cuenta completo. */
  findMembersWithBilling(): Promise<ReportMemberBillingRow[]> {
    return prisma.memberProfile.findMany({
      where: {
        user: {
          role: Role.MEMBER,
          deletedAt: null,
        },
      },
      select: memberBillingSelect,
      orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
    });
  }

  /** Lote de nóminas dentro del rango de períodos [fromPeriod, toPeriod]. */
  findPayrollsBatch(params: {
    fromPeriod: string;
    toPeriod: string;
    skip: number;
    take: number;
  }): Promise<PayrollReportRow[]> {
    return prisma.payroll.findMany({
      where: {
        period: { gte: params.fromPeriod, lte: params.toPeriod },
      },
      select: payrollReportSelect,
      orderBy: [{ period: 'asc' }, { trainer: { user: { lastName: 'asc' } } }, { id: 'asc' }],
      skip: params.skip,
      take: params.take,
    });
  }

  /** Lote de ingresos QR registrados en recepción dentro del rango [from, toExclusive). */
  findAccessLogsBatch(params: {
    from: Date;
    toExclusive: Date;
    skip: number;
    take: number;
  }): Promise<AccessReportRow[]> {
    return prisma.accessLog.findMany({
      where: {
        scannedAt: { gte: params.from, lt: params.toExclusive },
      },
      select: accessReportSelect,
      orderBy: [{ scannedAt: 'asc' }, { id: 'asc' }],
      skip: params.skip,
      take: params.take,
    });
  }
}

export const reportRepository = new ReportRepository();
