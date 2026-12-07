import type { MembershipPrice } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

export class PriceRepository {
  /** Historial completo: el más reciente primero. */
  findAll(): Promise<MembershipPrice[]> {
    return prisma.membershipPrice.findMany({
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** Precio vigente a una fecha: el de mayor validFrom <= date. Si hay empate, el último cargado. */
  findCurrent(date: Date): Promise<MembershipPrice | null> {
    return prisma.membershipPrice.findFirst({
      where: { validFrom: { lte: date } },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  create(data: {
    amount: number;
    validFrom: Date;
    createdById: string;
  }): Promise<MembershipPrice> {
    return prisma.membershipPrice.create({ data });
  }
}

export const priceRepository = new PriceRepository();