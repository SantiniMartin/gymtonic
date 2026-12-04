import type { Prisma, ProgressEntry } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

export interface FindProgressParams {
  memberId: string;
  from?: Date;
  to?: Date;
}

export interface CreateProgressData {
  date: Date;
  weightKg: number | null;
  heightCm: number | null;
  age: number | null;
  notes: string | null;
}

export interface UpdateProgressData {
  date?: Date;
  weightKg: number | null;
  heightCm: number | null;
  age: number | null;
  notes: string | null;
}

export class ProgressRepository {
  /** Serie de progreso del alumno ordenada por fecha, con rango opcional. */
  findByMember(params: FindProgressParams): Promise<ProgressEntry[]> {
    const { memberId, from, to } = params;

    const where: Prisma.ProgressEntryWhereInput = {
      memberId,
      ...((from || to) && { date: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
    };

    return prisma.progressEntry.findMany({
      where,
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Devuelve el registro solo si pertenece al alumno; si no existe o es de otro, null. */
  findOwned(id: string, memberId: string): Promise<ProgressEntry | null> {
    return prisma.progressEntry.findFirst({ where: { id, memberId } });
  }

  create(memberId: string, data: CreateProgressData): Promise<ProgressEntry> {
    return prisma.progressEntry.create({ data: { memberId, ...data } });
  }

  update(id: string, data: UpdateProgressData): Promise<ProgressEntry> {
    return prisma.progressEntry.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await prisma.progressEntry.delete({ where: { id } });
  }

  /** Fecha de nacimiento del alumno. Devuelve null si el alumno no tiene perfil. */
  findProfile(memberId: string): Promise<{ birthDate: Date | null } | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      select: { birthDate: true },
    });
  }

  updateBirthDate(memberId: string, birthDate: Date | null): Promise<{ birthDate: Date | null }> {
    return prisma.memberProfile.update({
      where: { userId: memberId },
      data: { birthDate },
      select: { birthDate: true },
    });
  }
}

export const progressRepository = new ProgressRepository();
