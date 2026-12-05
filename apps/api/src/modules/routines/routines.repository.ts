import type { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const routineInclude = {
  days: {
    orderBy: { order: 'asc' },
    include: {
      exercises: {
        orderBy: { order: 'asc' },
        include: { exercise: true },
      },
    },
  },
} satisfies Prisma.RoutineInclude;

const checkInclude = {
  routineDay: {
    include: { routine: { select: { id: true, name: true } } },
  },
  routineExercise: { include: { exercise: true } },
} satisfies Prisma.RoutineCheckInclude;

const pdfInclude = {
  ...routineInclude,
  member: { include: { user: { select: { firstName: true, lastName: true } } } },
  trainer: { include: { user: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.RoutineInclude;

export type RoutineWithDays = Prisma.RoutineGetPayload<{ include: typeof routineInclude }>;
export type CheckWithRelations = Prisma.RoutineCheckGetPayload<{ include: typeof checkInclude }>;
export type RoutineForPdf = Prisma.RoutineGetPayload<{ include: typeof pdfInclude }>;

export interface CreateCheckData {
  memberId: string;
  routineDayId: string;
  routineExerciseId: string | null;
  clientId: string | null;
}

export interface FindChecksParams {
  memberId: string;
  from?: Date;
  to?: Date;
}

export class RoutineRepository {
  findActiveByMember(memberId: string): Promise<RoutineWithDays[]> {
    return prisma.routine.findMany({
      where: { memberId, active: true },
      orderBy: { createdAt: 'desc' },
      include: routineInclude,
    });
  }

  findOwned(id: string, memberId: string): Promise<RoutineWithDays | null> {
    return prisma.routine.findFirst({
      where: { id, memberId },
      include: routineInclude,
    });
  }

  /** Rutina del alumno con los nombres de alumno y entrenador (para el PDF). */
  findOwnedForPdf(id: string, memberId: string): Promise<RoutineForPdf | null> {
    return prisma.routine.findFirst({
      where: { id, memberId },
      include: pdfInclude,
    });
  }

  /** Rutina armada por el entrenador, con los nombres de alumno y entrenador (para el PDF). */
  findOfTrainerForPdf(id: string, trainerId: string): Promise<RoutineForPdf | null> {
    return prisma.routine.findFirst({
      where: { id, trainerId },
      include: pdfInclude,
    });
  }

  /** Día de una rutina que pertenece al alumno. */
  findDayOwned(routineDayId: string, memberId: string) {
    return prisma.routineDay.findFirst({
      where: { id: routineDayId, routine: { memberId } },
    });
  }

  /** Ejercicio que pertenece al día indicado. */
  findExerciseInDay(routineExerciseId: string, routineDayId: string) {
    return prisma.routineExercise.findFirst({
      where: { id: routineExerciseId, routineDayId },
    });
  }

  findCheckByClientId(memberId: string, clientId: string): Promise<CheckWithRelations | null> {
    return prisma.routineCheck.findUnique({
      where: { memberId_clientId: { memberId, clientId } },
      include: checkInclude,
    });
  }

  createCheck(data: CreateCheckData): Promise<CheckWithRelations> {
    return prisma.routineCheck.create({
      data,
      include: checkInclude,
    });
  }

  findCheckOwned(id: string, memberId: string) {
    return prisma.routineCheck.findFirst({ where: { id, memberId } });
  }

  async deleteCheck(id: string): Promise<void> {
    await prisma.routineCheck.delete({ where: { id } });
  }

  findChecks(params: FindChecksParams): Promise<CheckWithRelations[]> {
    // "to" es un día completo: se incluye hasta las 23:59 de esa fecha.
    const completedAt: Prisma.DateTimeFilter = {
      ...(params.from && { gte: params.from }),
      ...(params.to && { lt: new Date(params.to.getTime() + DAY_MS) }),
    };

    return prisma.routineCheck.findMany({
      where: {
        memberId: params.memberId,
        ...(params.from || params.to ? { completedAt } : {}),
      },
      orderBy: { completedAt: 'desc' },
      include: checkInclude,
    });
  }
}

export const routineRepository = new RoutineRepository();