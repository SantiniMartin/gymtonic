import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';
import { parseDateOnly } from '../progress/progress.dto.js';
import type { ExerciseCache } from '@prisma/client';
import type { CheckWithRelations, RoutineWithDays } from './routines.repository.js';

const MAX_CLIENT_ID_LENGTH = 64;

/** Parámetro :id de /api/me/routines/:id y /api/me/routines/checks/:id */
export class RoutineIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): RoutineIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new RoutineIdParamsDto(params.id);
  }
}

/** POST /api/me/routines/checks (sin routineExerciseId se marca el día completo) */
export class CreateRoutineCheckDto {
  constructor(
    public readonly routineDayId: string,
    public readonly routineExerciseId: string | null,
    public readonly clientId: string | null,
  ) {}

  static fromBody(body: any): CreateRoutineCheckDto {
    const errors: string[] = [];

    const routineDayId = body?.routineDayId;
    if (!isUuid(routineDayId)) errors.push('routineDayId: debe ser un UUID válido');

    let routineExerciseId: string | null = null;
    if (body?.routineExerciseId !== undefined && body.routineExerciseId !== null) {
      if (isUuid(body.routineExerciseId)) routineExerciseId = body.routineExerciseId;
      else errors.push('routineExerciseId: debe ser un UUID válido');
    }

    let clientId: string | null = null;
    if (body?.clientId !== undefined && body.clientId !== null) {
      const value = typeof body.clientId === 'string' ? body.clientId.trim() : '';
      if (value.length > 0 && value.length <= MAX_CLIENT_ID_LENGTH) clientId = value;
      else errors.push(`clientId: debe ser texto de 1 a ${MAX_CLIENT_ID_LENGTH} caracteres`);
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreateRoutineCheckDto(routineDayId, routineExerciseId, clientId);
  }
}

/** GET /api/me/history?from=YYYY-MM-DD&to=YYYY-MM-DD */
export class HistoryQueryDto {
  constructor(
    public readonly from?: Date,
    public readonly to?: Date,
  ) {}

  static fromQuery(query: Record<string, unknown>): HistoryQueryDto {
    const errors: string[] = [];
    let from: Date | undefined;
    let to: Date | undefined;

    if (query.from !== undefined && query.from !== '') {
      from = parseDateOnly(query.from) ?? undefined;
      if (!from) errors.push('from: formato YYYY-MM-DD');
    }
    if (query.to !== undefined && query.to !== '') {
      to = parseDateOnly(query.to) ?? undefined;
      if (!to) errors.push('to: formato YYYY-MM-DD');
    }
    if (errors.length === 0 && from && to && from > to) {
      errors.push('from: no puede ser posterior a to');
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new HistoryQueryDto(from, to);
  }
}

// ── Salida ──

type RoutineExerciseEntity = RoutineWithDays['days'][number]['exercises'][number];
type RoutineDayEntity = RoutineWithDays['days'][number];

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class ExerciseInfoResponseDto {
  constructor(
    public readonly externalId: string,
    public readonly name: string,
    public readonly gifUrl: string | null,
    public readonly targetMuscles: string[],
    public readonly bodyParts: string[],
    public readonly equipments: string[],
    public readonly secondaryMuscles: string[],
    public readonly instructions: unknown,
  ) {}

  static fromEntity(e: ExerciseCache): ExerciseInfoResponseDto {
    return new ExerciseInfoResponseDto(
      e.externalId,
      e.name,
      e.gifUrl,
      e.targetMuscles,
      e.bodyParts,
      e.equipments,
      e.secondaryMuscles,
      e.instructions,
    );
  }
}

export class RoutineExerciseResponseDto {
  constructor(
    public readonly id: string,
    public readonly order: number,
    public readonly sets: number,
    public readonly reps: string,
    public readonly restSec: number | null,
    public readonly weightKg: number | null,
    public readonly notes: string | null,
    public readonly exercise: ExerciseInfoResponseDto,
  ) {}

  static fromEntity(e: RoutineExerciseEntity): RoutineExerciseResponseDto {
    return new RoutineExerciseResponseDto(
      e.id,
      e.order,
      e.sets,
      e.reps,
      e.restSec,
      e.weightKg?.toNumber() ?? null,
      e.notes,
      ExerciseInfoResponseDto.fromEntity(e.exercise),
    );
  }
}

export class RoutineDayResponseDto {
  constructor(
    public readonly id: string,
    public readonly order: number,
    public readonly dayOfWeek: number | null,
    public readonly title: string,
    public readonly exercises: RoutineExerciseResponseDto[],
  ) {}

  static fromEntity(e: RoutineDayEntity): RoutineDayResponseDto {
    return new RoutineDayResponseDto(
      e.id,
      e.order,
      e.dayOfWeek,
      e.title,
      e.exercises.map(RoutineExerciseResponseDto.fromEntity),
    );
  }
}

export class RoutineResponseDto {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly startDate: string,
    public readonly endDate: string | null,
    public readonly days: RoutineDayResponseDto[],
  ) {}

  static fromEntity(e: RoutineWithDays): RoutineResponseDto {
    return new RoutineResponseDto(
      e.id,
      e.name,
      e.description,
      dateOnly(e.startDate),
      e.endDate ? dateOnly(e.endDate) : null,
      e.days.map(RoutineDayResponseDto.fromEntity),
    );
  }
}

export class RoutineCheckResponseDto {
  constructor(
    public readonly id: string,
    public readonly clientId: string | null,
    public readonly completedAt: string,
    public readonly routine: { id: string; name: string },
    public readonly day: { id: string; title: string },
    public readonly exercise: { id: string; name: string } | null,
  ) {}

  static fromEntity(e: CheckWithRelations): RoutineCheckResponseDto {
    return new RoutineCheckResponseDto(
      e.id,
      e.clientId,
      e.completedAt.toISOString(),
      { id: e.routineDay.routine.id, name: e.routineDay.routine.name },
      { id: e.routineDay.id, title: e.routineDay.title },
      e.routineExercise
        ? { id: e.routineExercise.id, name: e.routineExercise.exercise.name }
        : null,
    );
  }
}

export interface HistoryRoutineGroup {
  routineId: string;
  routineName: string;
  checks: RoutineCheckResponseDto[];
}

export interface HistoryDateGroup {
  date: string;
  routines: HistoryRoutineGroup[];
}

/** Agrupa los checks por fecha y, dentro de cada fecha, por rutina (los más recientes primero). */
export function groupHistory(checks: CheckWithRelations[]): HistoryDateGroup[] {
  const byDate = new Map<string, Map<string, HistoryRoutineGroup>>();

  for (const check of checks) {
    const date = dateOnly(check.completedAt);
    const routine = check.routineDay.routine;

    let routines = byDate.get(date);
    if (!routines) {
      routines = new Map();
      byDate.set(date, routines);
    }

    let group = routines.get(routine.id);
    if (!group) {
      group = { routineId: routine.id, routineName: routine.name, checks: [] };
      routines.set(routine.id, group);
    }
    group.checks.push(RoutineCheckResponseDto.fromEntity(check));
  }

  return [...byDate].map(([date, routines]) => ({ date, routines: [...routines.values()] }));
}