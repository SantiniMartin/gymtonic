import type { MemberProfile, Schedule } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import type { ScheduleData } from '../schedules/schedules.repository.js';
import type { TrainerWithProfile } from '../trainers/trainers.dto.js';

export type MemberOnboardingProfile = MemberProfile & {
  trainer: TrainerWithProfile | null;
  schedules: Schedule[];
};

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

  /** Devuelve si el alumno completó el onboarding, o null si no tiene perfil. */
  findOnboardingStatus(memberId: string): Promise<{ onboardingCompleted: boolean } | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      select: { onboardingCompleted: true },
    });
  }

  /** Perfil completo de onboarding del alumno: estado, entrenador asignado y horarios. */
  findOnboardingProfile(memberId: string): Promise<MemberOnboardingProfile | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      include: {
        trainer: {
          include: {
            trainerProfile: {
              include: { availability: { orderBy: { dayOfWeek: 'asc' } } },
            },
          },
        },
        schedules: {
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        },
      },
    });
  }

  /**
   * Guarda los horarios iniciales, asigna el entrenador y marca `onboardingCompleted = true`
   * en una única transacción atómica.
   */
  completeOnboarding(
    memberId: string,
    trainerId: string,
    schedules: ScheduleData[],
  ): Promise<Schedule[]> {
    return prisma.$transaction(async (tx) => {
      await tx.schedule.deleteMany({ where: { memberId } });
      await tx.schedule.createMany({
        data: schedules.map((s) => ({
          memberId,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
        })),
      });
      await tx.memberProfile.update({
        where: { userId: memberId },
        data: { trainerId, onboardingCompleted: true },
      });
      return tx.schedule.findMany({
        where: { memberId },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      });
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
