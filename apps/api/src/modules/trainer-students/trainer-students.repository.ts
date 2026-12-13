import { AccessResult, InvoiceStatus } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { StudentDetailEntity, StudentListEntity } from './trainer-students.dto.js';

export interface FindStudentsParams {
  trainerId: string;
  search?: string;
  skip: number;
  take: number;
}

/** Datos del usuario que se muestran al entrenador (nunca el hash de la contraseña). */
const userSelect = {
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
} satisfies Prisma.UserSelect;

/** Último ingreso real al gimnasio: los accesos denegados no cuentan. */
const lastAccessSelect = {
  where: { result: { in: [AccessResult.ALLOWED, AccessResult.WARNED] } },
  orderBy: { scannedAt: 'desc' },
  take: 1,
  select: { scannedAt: true },
} satisfies Prisma.MemberProfile$accessLogsArgs;

/** Día de hoy a medianoche: una cuota está vencida si su vencimiento es anterior. */
function startOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** Alcanza para la adherencia del mes y el último cumplimiento de cada día de la rutina. */
function checksSince(): Date {
  return new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
}

/** Cuotas sin pagar con el vencimiento ya pasado. */
function overdueInvoicesCount() {
  return {
    select: {
      invoices: {
        where: { status: { not: InvoiceStatus.PAID }, dueDate: { lt: startOfToday() } },
      },
    },
  } satisfies Prisma.MemberProfileCountOutputTypeDefaultArgs;
}

export class TrainerStudentRepository {
  /** Alumnos del entrenador (sin eliminados), con filtro opcional por nombre o email. */
  async findStudents(params: FindStudentsParams): Promise<{
    items: StudentListEntity[];
    total: number;
  }> {
    const { trainerId, search, skip, take } = params;

    const where: Prisma.MemberProfileWhereInput = {
      trainerId,
      user: {
        deletedAt: null,
        ...(search && {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }),
      },
    };

    const [items, total] = await prisma.$transaction([
      prisma.memberProfile.findMany({
        where,
        orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
        skip,
        take,
        select: {
          userId: true,
          user: { select: userSelect },
          routines: {
            where: { active: true },
            orderBy: { startDate: 'desc' },
            take: 1,
            select: { id: true, name: true },
          },
          accessLogs: lastAccessSelect,
          schedules: {
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
            select: { dayOfWeek: true, startTime: true, endTime: true },
          },
          _count: overdueInvoicesCount(),
        },
      }),
      prisma.memberProfile.count({ where }),
    ]);

    return { items, total };
  }

  /**
   * Detalle de un alumno, buscado por id y por entrenador a la vez: si no existe,
   * fue eliminado o es de otro entrenador, devuelve null.
   */
  findStudentDetail(trainerId: string, studentId: string): Promise<StudentDetailEntity | null> {
    return prisma.memberProfile.findFirst({
      where: { userId: studentId, trainerId, user: { deletedAt: null } },
      select: {
        userId: true,
        birthDate: true,
        membershipStartDate: true,
        user: { select: userSelect },
        schedules: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
        },
        progress: {
          orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, date: true, weightKg: true, heightCm: true, age: true, notes: true },
        },
        routines: {
          orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            name: true,
            description: true,
            startDate: true,
            endDate: true,
            active: true,
          },
        },
        routineChecks: {
          where: { completedAt: { gte: checksSince() } },
          select: { completedAt: true, routineDayId: true, routineExerciseId: true },
        },
        accessLogs: lastAccessSelect,
        _count: overdueInvoicesCount(),
      },
    });
  }
}

export const trainerStudentRepository = new TrainerStudentRepository();
