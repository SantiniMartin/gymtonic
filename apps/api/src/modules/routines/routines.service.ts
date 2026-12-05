import { Prisma } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import {
  CreateRoutineCheckDto,
  groupHistory,
  HistoryQueryDto,
  RoutineCheckResponseDto,
  RoutineResponseDto,
  type HistoryDateGroup,
} from './routines.dto.js';
import { routineRepository } from './routines.repository.js';

export interface CreateCheckResult {
  check: RoutineCheckResponseDto;
  /** false si el clientId ya existía y se devolvió el check anterior. */
  created: boolean;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export class RoutineService {
  async list(memberId: string): Promise<RoutineResponseDto[]> {
    const routines = await routineRepository.findActiveByMember(memberId);
    return routines.map(RoutineResponseDto.fromEntity);
  }

  async getById(memberId: string, id: string): Promise<RoutineResponseDto> {
    // Una rutina inexistente o de otro alumno responde igual: 404.
    const routine = await routineRepository.findOwned(id, memberId);
    if (!routine) throw HttpError.notFound('Rutina no encontrada');
    return RoutineResponseDto.fromEntity(routine);
  }

    /** Rutina del alumno lista para el PDF. Si no existe o es de otro alumno: 404. */
  async getPdfForMember(memberId: string, id: string) {
    const routine = await routineRepository.findOwnedForPdf(id, memberId);
    if (!routine) throw HttpError.notFound('Rutina no encontrada');
    return routine;
  }

  /** Rutina del entrenador lista para el PDF. Si no existe o es de otro entrenador: 404. */
  async getPdfForTrainer(trainerId: string, id: string) {
    const routine = await routineRepository.findOfTrainerForPdf(id, trainerId);
    if (!routine) throw HttpError.notFound('Rutina no encontrada');
    return routine;
  }

  async createCheck(memberId: string, dto: CreateRoutineCheckDto): Promise<CreateCheckResult> {
    // Idempotencia: el mismo clientId devuelve el check que ya existe.
    if (dto.clientId) {
      const existing = await routineRepository.findCheckByClientId(memberId, dto.clientId);
      if (existing) return { check: RoutineCheckResponseDto.fromEntity(existing), created: false };
    }

    const day = await routineRepository.findDayOwned(dto.routineDayId, memberId);
    if (!day) throw HttpError.notFound('Día de rutina no encontrado');

    if (dto.routineExerciseId) {
      const exercise = await routineRepository.findExerciseInDay(dto.routineExerciseId, day.id);
      if (!exercise) throw HttpError.notFound('Ejercicio no encontrado en ese día');
    }

    try {
      const check = await routineRepository.createCheck({
        memberId,
        routineDayId: day.id,
        routineExerciseId: dto.routineExerciseId,
        clientId: dto.clientId,
      });
      return { check: RoutineCheckResponseDto.fromEntity(check), created: true };
    } catch (error) {
      // Dos pedidos simultáneos con el mismo clientId: gana el primero y el otro lo devuelve.
      if (dto.clientId && isUniqueViolation(error)) {
        const existing = await routineRepository.findCheckByClientId(memberId, dto.clientId);
        if (existing) {
          return { check: RoutineCheckResponseDto.fromEntity(existing), created: false };
        }
      }
      throw error;
    }
  }

  async deleteCheck(memberId: string, id: string): Promise<void> {
    const current = await routineRepository.findCheckOwned(id, memberId);
    if (!current) throw HttpError.notFound('Check no encontrado');

    await routineRepository.deleteCheck(id);
  }

  async history(memberId: string, query: HistoryQueryDto): Promise<HistoryDateGroup[]> {
    const checks = await routineRepository.findChecks({
      memberId,
      from: query.from,
      to: query.to,
    });
    return groupHistory(checks);
  }
}

export const routineService = new RoutineService();