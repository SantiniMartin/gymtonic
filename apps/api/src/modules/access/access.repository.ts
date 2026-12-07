import { AccessResult, InvoiceStatus, type Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const accessLogInclude = {
  member: {
    include: {
      user: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  },
} satisfies Prisma.AccessLogInclude;

export type AccessLogWithMember = Prisma.AccessLogGetPayload<{
  include: typeof accessLogInclude;
}>;

export interface FindAccessLogsParams {
  from?: Date;
  to?: Date;
  result?: AccessResult;
  memberId?: string;
  skip: number;
  take: number;
}

export interface CreateAccessLogInput {
  memberId: string;
  result: AccessResult;
  reason: string | null;
  unpaidInvoices: number;
  scannedAt: Date;
}

export class AccessRepository {
  /** Busca el alumno con su usuario y cuotas impagas (PENDING u OVERDUE) para evaluar acceso. */
  findMemberWithUnpaidInvoices(memberId: string) {
    return prisma.memberProfile.findFirst({
      where: {
        userId: memberId,
        user: { deletedAt: null },
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, status: true },
        },
        invoices: {
          where: { status: { not: InvoiceStatus.PAID } },
          select: { id: true, status: true, dueDate: true },
          orderBy: { dueDate: 'asc' },
        },
      },
    });
  }

  /** Busca el escaneo más reciente del alumno a partir de `since` para evitar duplicados. */
  findRecentLog(memberId: string, since: Date) {
    return prisma.accessLog.findFirst({
      where: {
        memberId,
        scannedAt: { gte: since },
      },
      orderBy: { scannedAt: 'desc' },
    });
  }

  createLog(data: CreateAccessLogInput) {
    return prisma.accessLog.create({ data });
  }

  async findLogsPaged(
    params: FindAccessLogsParams,
  ): Promise<{ items: AccessLogWithMember[]; total: number }> {
    const scannedAt: Prisma.DateTimeFilter = {
      ...(params.from && { gte: params.from }),
      ...(params.to && { lt: new Date(params.to.getTime() + DAY_MS) }),
    };

    const where: Prisma.AccessLogWhereInput = {
      ...(params.result && { result: params.result }),
      ...(params.memberId && { memberId: params.memberId }),
      ...(params.from || params.to ? { scannedAt } : {}),
    };

    const [items, total] = await prisma.$transaction([
      prisma.accessLog.findMany({
        where,
        include: accessLogInclude,
        orderBy: [{ scannedAt: 'desc' }, { id: 'desc' }],
        skip: params.skip,
        take: params.take,
      }),
      prisma.accessLog.count({ where }),
    ]);

    return { items, total };
  }
}

export const accessRepository = new AccessRepository();
