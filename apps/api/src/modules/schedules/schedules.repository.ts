import type { Schedule } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

export interface ScheduleData {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export class ScheduleRepository {
  /** Horarios del alumno, ordenados por día y hora de inicio. */
  findByMember(memberId: string): Promise<Schedule[]> {
    return prisma.schedule.findMany({
      where: { memberId },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  /** Devuelve el horario solo si pertenece al alumno; si no existe o es de otro, null. */
  findOwned(id: string, memberId: string): Promise<Schedule | null> {
    return prisma.schedule.findFirst({ where: { id, memberId } });
  }

  /**
   * Busca un horario del mismo día que se superponga con el rango dado.
   * Dos rangos se superponen si cada uno empieza antes de que el otro termine:
   * los horarios pegados (08:00-09:00 y 09:00-10:00) no cuentan.
   * `excludeId` evita que, al editar, un horario choque consigo mismo.
   */
  findOverlapping(
    memberId: string,
    data: ScheduleData,
    excludeId?: string,
  ): Promise<Schedule | null> {
    return prisma.schedule.findFirst({
      where: {
        memberId,
        dayOfWeek: data.dayOfWeek,
        startTime: { lt: data.endTime },
        endTime: { gt: data.startTime },
        ...(excludeId && { id: { not: excludeId } }),
      },
    });
  }

  create(memberId: string, data: ScheduleData): Promise<Schedule> {
    return prisma.schedule.create({ data: { memberId, ...data } });
  }

  update(id: string, data: ScheduleData): Promise<Schedule> {
    return prisma.schedule.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await prisma.schedule.delete({ where: { id } });
  }
}

export const scheduleRepository = new ScheduleRepository();
