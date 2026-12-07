import { UserStatus, type Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { RoutineDayInput } from './routines.dto.js';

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

export interface FindTrainerRoutinesParams {
  trainerId: string;
  memberId?: string;
  active?: boolean;
}

export interface CreateRoutineData {
  trainerId: string;
  memberId: string;
  name: string;
  description: string | null;
  startDate?: Date;
  endDate: Date | null;
  active: boolean;
  days: RoutineDayInput[];
}

export interface UpdateRoutineData {
  name?: string;
  description?: string | null;
  startDate?: Date;
  endDate?: Date | null;
  active?: boolean;
  days?: RoutineDayInput[];
}

function mapDaysCreate(days: RoutineDayInput[]) {
  return days.map((day) => ({
    order: day.order,
    dayOfWeek: day.dayOfWeek,
    title: day.title,
    exercises: {
      create: day.exercises.map((ex) => ({
        exerciseExternalId: ex.exerciseExternalId,
        order: ex.order,
        sets: ex.sets,
        reps: ex.reps,
        restSec: ex.restSec,
        weightKg: ex.weightKg,
        notes: ex.notes,
      })),
    },
  }));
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

  // ────────────────────────── Entrenador ──────────────────────────

  /** Perfil del alumno activo para verificar a qué entrenador pertenece. */
  findMemberForAssignment(memberId: string) {
    return prisma.memberProfile.findFirst({
      where: {
        userId: memberId,
        user: { deletedAt: null, status: UserStatus.ACTIVE },
      },
      select: { userId: true, trainerId: true },
    });
  }

  findByTrainer(params: FindTrainerRoutinesParams): Promise<RoutineWithDays[]> {
    return prisma.routine.findMany({
      where: {
        trainerId: params.trainerId,
        ...(params.memberId !== undefined && { memberId: params.memberId }),
        ...(params.active !== undefined && { active: params.active }),
      },
      orderBy: { createdAt: 'desc' },
      include: routineInclude,
    });
  }

  findOwnedByTrainer(id: string, trainerId: string): Promise<RoutineWithDays | null> {
    return prisma.routine.findFirst({
      where: { id, trainerId },
      include: routineInclude,
    });
  }

  createForTrainer(data: CreateRoutineData): Promise<RoutineWithDays> {
    return prisma.routine.create({
      data: {
        trainerId: data.trainerId,
        memberId: data.memberId,
        name: data.name,
        description: data.description,
        ...(data.startDate !== undefined && { startDate: data.startDate }),
        endDate: data.endDate,
        active: data.active,
        days: { create: mapDaysCreate(data.days) },
      },
      include: routineInclude,
    });
  }

  updateForTrainer(id: string, data: UpdateRoutineData): Promise<RoutineWithDays> {
    const scalarData: Prisma.RoutineUpdateInput = {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.startDate !== undefined && { startDate: data.startDate }),
      ...(data.endDate !== undefined && { endDate: data.endDate }),
      ...(data.active !== undefined && { active: data.active }),
    };

    if (!data.days) {
      return prisma.routine.update({
        where: { id },
        data: scalarData,
        include: routineInclude,
      });
    }

    const days = data.days;
    return prisma.$transaction(async (tx) => {
      await tx.routineDay.deleteMany({ where: { routineId: id } });
      return tx.routine.update({
        where: { id },
        data: {
          ...scalarData,
          days: { create: mapDaysCreate(days) },
        },
        include: routineInclude,
      });
    });
  }

  async deleteById(id: string): Promise<void> {
    await prisma.routine.delete({ where: { id } });
  }
}

export const routineRepository = new RoutineRepository();
