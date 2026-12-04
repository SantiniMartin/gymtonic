import { HttpError } from '../../lib/http-error.js';
import { TrainerResponseDto } from '../trainers/trainers.dto.js';
import { trainerRepository } from '../trainers/trainers.repository.js';
import type { ChangeTrainerDto } from './members.dto.js';
import { memberRepository } from './members.repository.js';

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