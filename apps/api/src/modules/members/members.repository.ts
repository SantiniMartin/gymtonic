import { prisma } from '../../db/prisma.js';

export class MemberRepository {
  /**
   * Devuelve el entrenador asignado al alumno (puede ser null si todavía no eligió),
   * o null si el alumno no existe.
   */
  findTrainerAssignment(memberId: string): Promise<{ trainerId: string | null } | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      select: { trainerId: true },
    });
  }

  /**
   * Asigna un entrenador nuevo al alumno y desactiva sus rutinas activas que
   * pertenecen a otro entrenador. Todo en una transacción: o se hace todo o nada.
   */
  async changeTrainer(
    memberId: string,
    trainerId: string,
  ): Promise<{ deactivatedRoutines: number }> {
    const [, routines] = await prisma.$transaction([
      prisma.memberProfile.update({ where: { userId: memberId }, data: { trainerId } }),
      prisma.routine.updateMany({
        where: { memberId, active: true, trainerId: { not: trainerId } },
        data: { active: false },
      }),
    ]);
    return { deactivatedRoutines: routines.count };
  }
}

export const memberRepository = new MemberRepository();