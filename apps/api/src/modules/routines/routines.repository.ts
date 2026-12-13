import { UserStatus, type Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { RoutineDayInput, RoutineExerciseInput } from './routines.dto.js';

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
  completedAt?: Date;
}

export interface BatchCheckInsertItem {
  routineDayId: string;
  routineExerciseId: string | null;
  clientId: string;
  completedAt?: Date;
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

function mapExercise(ex: RoutineExerciseInput) {
  return {
    exerciseExternalId: ex.exerciseExternalId,
    order: ex.order,
    sets: ex.sets,
    reps: ex.reps,
    restSec: ex.restSec,
    weightKg: ex.weightKg,
    notes: ex.notes,
  };
}

function mapDaysCreate(days: RoutineDayInput[]) {
  return days.map((day) => ({
    order: day.order,
    dayOfWeek: day.dayOfWeek,
    title: day.title,
    exercises: { create: day.exercises.map(mapExercise) },
  }));
}

/**
 * Deja los días de la rutina como los pide `days` sin recrear lo que ya existe: los checks del
 * alumno cuelgan de cada día y ejercicio y se borran en cascada con ellos. Se conserva lo que
 * llega con su `id` (y, en un ejercicio, sigue siendo el mismo del catálogo); el resto se borra
 * o se crea.
 */
export async function syncRoutineDays(
  tx: Prisma.TransactionClient,
  routineId: string,
  days: RoutineDayInput[],
): Promise<void> {
  const current = await tx.routineDay.findMany({
    where: { routineId },
    select: { id: true, exercises: { select: { id: true, exerciseExternalId: true } } },
  });
  const byId = new Map(current.map((day) => [day.id, day]));
  const keptDayIds = days.flatMap((day) => (day.id && byId.has(day.id) ? [day.id] : []));

  await tx.routineDay.deleteMany({ where: { routineId, id: { notIn: keptDayIds } } });
  // El orden es único por rutina: se corre a valores temporales para poder intercambiarlo.
  for (const [index, id] of keptDayIds.entries()) {
    await tx.routineDay.update({ where: { id }, data: { order: -(index + 1) } });
  }

  for (const day of days) {
    const existing = day.id ? byId.get(day.id) : undefined;
    const data = { order: day.order, dayOfWeek: day.dayOfWeek, title: day.title };

    if (!existing) {
      await tx.routineDay.create({
        data: { ...data, routineId, exercises: { create: day.exercises.map(mapExercise) } },
      });
      continue;
    }

    const rows = new Map(existing.exercises.map((ex) => [ex.id, ex.exerciseExternalId]));
    const isKept = (ex: RoutineExerciseInput) =>
      Boolean(ex.id) && rows.get(ex.id!) === ex.exerciseExternalId;

    await tx.routineExercise.deleteMany({
      where: {
        routineDayId: existing.id,
        id: { notIn: day.exercises.filter(isKept).map((ex) => ex.id!) },
      },
    });
    for (const ex of day.exercises) {
      if (isKept(ex)) {
        await tx.routineExercise.update({ where: { id: ex.id! }, data: mapExercise(ex) });
      } else {
        await tx.routineExercise.create({
          data: { ...mapExercise(ex), routineDayId: existing.id },
        });
      }
    }
    await tx.routineDay.update({ where: { id: existing.id }, data });
  }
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

  /** Busca en una sola consulta todos los checks ya existentes para una lista de `clientId`. */
  findChecksByClientIds(memberId: string, clientIds: string[]): Promise<CheckWithRelations[]> {
    if (clientIds.length === 0) return Promise.resolve([]);
    return prisma.routineCheck.findMany({
      where: { memberId, clientId: { in: clientIds } },
      include: checkInclude,
    });
  }

  /** Devuelve los ids de días que existen y pertenecen a alguna rutina del alumno. */
  findDaysOwnedByIds(memberId: string, dayIds: string[]): Promise<Array<{ id: string }>> {
    if (dayIds.length === 0) return Promise.resolve([]);
    return prisma.routineDay.findMany({
      where: { id: { in: dayIds }, routine: { memberId } },
      select: { id: true },
    });
  }

  /** Devuelve los ejercicios indicados con su `routineDayId` para validar pertenencia en lote. */
  findExercisesByIds(exerciseIds: string[]): Promise<Array<{ id: string; routineDayId: string }>> {
    if (exerciseIds.length === 0) return Promise.resolve([]);
    return prisma.routineExercise.findMany({
      where: { id: { in: exerciseIds } },
      select: { id: true, routineDayId: true },
    });
  }

  createCheck(data: CreateCheckData): Promise<CheckWithRelations> {
    return prisma.routineCheck.create({
      data,
      include: checkInclude,
    });
  }

  /**
   * Inserta un lote de checks de forma atómica e idempotente (`skipDuplicates: true` sobre
   * `(memberId, clientId)`) y devuelve cuántos se insertaron junto con las entidades completas.
   */
  async createChecksBatch(
    memberId: string,
    items: BatchCheckInsertItem[],
  ): Promise<{ createdCount: number; checks: CheckWithRelations[] }> {
    if (items.length === 0) return { createdCount: 0, checks: [] };

    const clientIds = items.map((i) => i.clientId);
    return prisma.$transaction(async (tx) => {
      const inserted = await tx.routineCheck.createMany({
        data: items.map((item) => ({
          memberId,
          routineDayId: item.routineDayId,
          routineExerciseId: item.routineExerciseId,
          clientId: item.clientId,
          ...(item.completedAt ? { completedAt: item.completedAt } : {}),
        })),
        skipDuplicates: true,
      });

      const checks = await tx.routineCheck.findMany({
        where: { memberId, clientId: { in: clientIds } },
        include: checkInclude,
      });

      return { createdCount: inserted.count, checks };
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
      await syncRoutineDays(tx, id, days);
      return tx.routine.update({ where: { id }, data: scalarData, include: routineInclude });
    });
  }

  async deleteById(id: string): Promise<void> {
    await prisma.routine.delete({ where: { id } });
  }
}

export const routineRepository = new RoutineRepository();
