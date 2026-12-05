import { Role, UserStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import type { ScheduleData } from '../schedules/schedules.repository.js';
import { TrainerResponseDto } from '../trainers/trainers.dto.js';
import { trainerRepository } from '../trainers/trainers.repository.js';
import {
  OnboardingStatusResponseDto,
  type ChangeTrainerDto,
  type CompleteOnboardingDto,
} from './members.dto.js';
import { memberRepository } from './members.repository.js';

/**
 * Detecta si dos horarios de la misma lista se superponen el mismo día.
 * Horarios pegados (08:00-09:00 y 09:00-10:00) no se consideran superpuestos.
 */
function hasOverlappingSchedules(schedules: ScheduleData[]): boolean {
  const byDay = new Map<number, ScheduleData[]>();
  for (const s of schedules) {
    const list = byDay.get(s.dayOfWeek) ?? [];
    list.push(s);
    byDay.set(s.dayOfWeek, list);
  }

  for (const daySchedules of byDay.values()) {
    const sorted = [...daySchedules].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.startTime < sorted[i - 1]!.endTime) {
        return true;
      }
    }
  }

  return false;
}

export class MemberService {
  /**
   * Verifica que el alumno pertenezca al entrenador.
   * Alumno inexistente → 404. Alumno de otro entrenador (o sin entrenador) → 403.
   */
  async assertTrainerOwnsMember(trainerId: string, memberId: string): Promise<void> {
    const assignment = await memberRepository.findTrainerAssignment(memberId);
    if (!assignment) throw HttpError.notFound('Alumno no encontrado');
    if (assignment.trainerId !== trainerId) {
      throw HttpError.forbidden('Este alumno no pertenece a tu grupo');
    }
  }

  /** Devuelve el estado de onboarding del alumno (completado, entrenador y horarios). */
  async getOnboarding(memberId: string): Promise<OnboardingStatusResponseDto> {
    const profile = await memberRepository.findOnboardingProfile(memberId);
    if (!profile) throw HttpError.notFound('Alumno no encontrado');

    const activeTrainer =
      profile.trainer &&
      profile.trainer.role === Role.TRAINER &&
      profile.trainer.status === UserStatus.ACTIVE &&
      profile.trainer.deletedAt === null
        ? profile.trainer
        : null;

    return OnboardingStatusResponseDto.fromData(
      profile.onboardingCompleted,
      activeTrainer,
      profile.schedules,
    );
  }

  /**
   * Completa el onboarding del alumno nuevo en una transacción:
   * valida que no esté ya completado, que los horarios no se superpongan y que el entrenador
   * exista, esté activo y tenga rol TRAINER.
   */
  async completeOnboarding(
    memberId: string,
    dto: CompleteOnboardingDto,
  ): Promise<OnboardingStatusResponseDto> {
    const status = await memberRepository.findOnboardingStatus(memberId);
    if (!status) throw HttpError.notFound('Alumno no encontrado');
    if (status.onboardingCompleted) {
      throw HttpError.conflict('El onboarding ya fue completado');
    }

    if (hasOverlappingSchedules(dto.schedules)) {
      throw HttpError.conflict('Los horarios seleccionados se superponen en el mismo día');
    }

    const trainer = await trainerRepository.findActiveById(dto.trainerId);
    if (!trainer) throw HttpError.notFound('Entrenador no encontrado');

    const schedules = await memberRepository.completeOnboarding(
      memberId,
      dto.trainerId,
      dto.schedules,
    );

    return OnboardingStatusResponseDto.fromData(true, trainer, schedules);
  }

  /**
   * El alumno cambia de entrenador. Sus rutinas activas del entrenador anterior
   * se desactivan. Si elige al mismo entrenador que ya tiene, no cambia nada.
   */
  async changeTrainer(memberId: string, dto: ChangeTrainerDto): Promise<TrainerResponseDto> {
    const trainer = await trainerRepository.findActiveById(dto.trainerId);
    if (!trainer) throw HttpError.notFound('Entrenador no encontrado');

    const assignment = await memberRepository.findTrainerAssignment(memberId);
    if (!assignment) throw HttpError.notFound('Alumno no encontrado');

    if (assignment.trainerId !== dto.trainerId) {
      await memberRepository.changeTrainer(memberId, dto.trainerId);
    }
    return TrainerResponseDto.fromEntity(trainer);
  }
}

export const memberService = new MemberService();
