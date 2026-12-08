import { NotificationType, Prisma } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { exerciseService } from '../exercises/exercises.service.js';
import { notificationService } from '../notifications/notifications.service.js';
import {
  BatchRoutineChecksResponseDto,
  CreateRoutineCheckDto,
  CreateRoutineChecksBatchDto,
  CreateTrainerRoutineDto,
  groupHistory,
  HistoryQueryDto,
  ListTrainerRoutinesQueryDto,
  RoutineCheckResponseDto,
  RoutineResponseDto,
  TrainerRoutineResponseDto,
  UpdateTrainerRoutineDto,
  type BatchRoutineCheckItemInput,
  type HistoryDateGroup,
  type RoutineDayInput,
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

  /**
   * Sincroniza un lote de checks creados offline de forma idempotente por `clientId`:
   * - Deduplica entradas repetidas dentro del mismo lote.
   * - Resuelve en consultas agrupadas (sin N+1) cuáles ya existen y valida pertenencia de los nuevos.
   * - Si se reenvía el mismo lote, no crea ningún check nuevo y devuelve los existentes.
   */
  async createChecksBatch(
    memberId: string,
    dto: CreateRoutineChecksBatchDto,
  ): Promise<BatchRoutineChecksResponseDto> {
    const uniqueByClientId = new Map<string, BatchRoutineCheckItemInput>();
    for (const item of dto.checks) {
      if (!uniqueByClientId.has(item.clientId)) {
        uniqueByClientId.set(item.clientId, item);
      }
    }

    const uniqueClientIds = [...uniqueByClientId.keys()];
    const existing = await routineRepository.findChecksByClientIds(memberId, uniqueClientIds);
    const resolvedByClientId = new Map(existing.map((c) => [c.clientId!, c]));

    const toCreate = [...uniqueByClientId.values()].filter(
      (item) => !resolvedByClientId.has(item.clientId),
    );

    let createdCount = 0;

    if (toCreate.length > 0) {
      const uniqueDayIds = [...new Set(toCreate.map((item) => item.routineDayId))];
      const ownedDays = await routineRepository.findDaysOwnedByIds(memberId, uniqueDayIds);
      const ownedDayIdSet = new Set(ownedDays.map((d) => d.id));

      for (const dayId of uniqueDayIds) {
        if (!ownedDayIdSet.has(dayId)) {
          throw HttpError.notFound('Día de rutina no encontrado');
        }
      }

      const uniqueExerciseIds = [
        ...new Set(
          toCreate.map((item) => item.routineExerciseId).filter((id): id is string => id !== null),
        ),
      ];

      if (uniqueExerciseIds.length > 0) {
        const exercises = await routineRepository.findExercisesByIds(uniqueExerciseIds);
        const exerciseDayMap = new Map(exercises.map((ex) => [ex.id, ex.routineDayId]));

        for (const item of toCreate) {
          if (!item.routineExerciseId) continue;
          const belongsToDayId = exerciseDayMap.get(item.routineExerciseId);
          if (belongsToDayId !== item.routineDayId) {
            throw HttpError.notFound('Ejercicio no encontrado en ese día');
          }
        }
      }

      const batchResult = await routineRepository.createChecksBatch(memberId, toCreate);
      createdCount = batchResult.createdCount;
      for (const check of batchResult.checks) {
        if (check.clientId) {
          resolvedByClientId.set(check.clientId, check);
        }
      }
    }

    const items = dto.checks.map((item) => {
      const entity = resolvedByClientId.get(item.clientId)!;
      return RoutineCheckResponseDto.fromEntity(entity);
    });

    const existingCount = dto.checks.length - createdCount;
    return new BatchRoutineChecksResponseDto(items, createdCount, existingCount);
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

  // ────────────────────────── Entrenador ──────────────────────────

  /** Garantiza que todos los ejercicios referenciados existan en ExerciseCache antes de guardar. */
  private async ensureExercisesCached(days: RoutineDayInput[]): Promise<void> {
    const uniqueIds = new Set<string>();
    for (const day of days) {
      for (const ex of day.exercises) {
        uniqueIds.add(ex.exerciseExternalId);
      }
    }
    for (const externalId of uniqueIds) {
      await exerciseService.getById(externalId);
    }
  }

  async listForTrainer(
    trainerId: string,
    query: ListTrainerRoutinesQueryDto,
  ): Promise<TrainerRoutineResponseDto[]> {
    const routines = await routineRepository.findByTrainer({
      trainerId,
      memberId: query.memberId,
      active: query.active,
    });
    return routines.map(TrainerRoutineResponseDto.fromEntity);
  }

  async getForTrainer(trainerId: string, id: string): Promise<TrainerRoutineResponseDto> {
    const routine = await routineRepository.findOwnedByTrainer(id, trainerId);
    if (!routine) throw HttpError.notFound('Rutina no encontrada');
    return TrainerRoutineResponseDto.fromEntity(routine);
  }

  async createForTrainer(
    trainerId: string,
    dto: CreateTrainerRoutineDto,
  ): Promise<TrainerRoutineResponseDto> {
    const member = await routineRepository.findMemberForAssignment(dto.memberId);
    if (!member) throw HttpError.notFound('Alumno no encontrado');
    if (member.trainerId !== trainerId) {
      throw HttpError.forbidden('Solo podés asignar rutinas a tus propios alumnos');
    }

    await this.ensureExercisesCached(dto.days);

    const routine = await routineRepository.createForTrainer({
      trainerId,
      memberId: dto.memberId,
      name: dto.name,
      description: dto.description,
      startDate: dto.startDate,
      endDate: dto.endDate,
      active: dto.active,
      days: dto.days,
    });

    if (routine.active) {
      await notificationService.sendPush({
        userId: routine.memberId,
        type: NotificationType.ROUTINE_ASSIGNED,
        title: 'Nueva rutina asignada',
        body: `Tu entrenador te asignó la rutina "${routine.name}".`,
        dedupeKey: `ROUTINE_ASSIGNED:${routine.id}`,
        url: `/routines/${routine.id}`,
      });
    }

    return TrainerRoutineResponseDto.fromEntity(routine);
  }

  async updateForTrainer(
    trainerId: string,
    id: string,
    dto: UpdateTrainerRoutineDto,
  ): Promise<TrainerRoutineResponseDto> {
    const current = await routineRepository.findOwnedByTrainer(id, trainerId);
    if (!current) throw HttpError.notFound('Rutina no encontrada');

    const effectiveStartDate = dto.startDate ?? current.startDate;
    const effectiveEndDate = dto.endDate !== undefined ? dto.endDate : current.endDate;
    if (effectiveEndDate && effectiveEndDate < effectiveStartDate) {
      throw HttpError.validation(['endDate: no puede ser anterior a startDate']);
    }

    if (dto.days) {
      await this.ensureExercisesCached(dto.days);
    }

    const updated = await routineRepository.updateForTrainer(id, {
      name: dto.name,
      description: dto.description,
      startDate: dto.startDate,
      endDate: dto.endDate,
      active: dto.active,
      days: dto.days,
    });
    return TrainerRoutineResponseDto.fromEntity(updated);
  }

  async deleteForTrainer(trainerId: string, id: string): Promise<void> {
    const current = await routineRepository.findOwnedByTrainer(id, trainerId);
    if (!current) throw HttpError.notFound('Rutina no encontrada');

    await routineRepository.deleteById(id);
  }
}

export const routineService = new RoutineService();
