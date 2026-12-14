import { HttpError } from '../../lib/http-error.js';
import { isDayOfWeek, isNonEmptyString, isUuid } from '../../lib/validators.js';
import { parseDateOnly } from '../progress/progress.dto.js';
import type { ExerciseCache } from '@prisma/client';
import { translateName, translateSteps } from '../exercises/i18n/translate.js';
import type { CheckWithRelations, RoutineWithDays } from './routines.repository.js';

const MAX_CLIENT_ID_LENGTH = 64;
const MAX_BATCH_CHECKS = 100;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_EXERCISE_ID_LENGTH = 100;
const MAX_REPS_LENGTH = 20;
const MAX_NOTES_LENGTH = 500;
const MAX_SETS = 100;
const MAX_REST_SEC = 3600;
const MAX_WEIGHT_KG = 1000;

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

export interface BatchRoutineCheckItemInput {
  clientId: string;
  routineDayId: string;
  routineExerciseId: string | null;
  completedAt?: Date;
}

/** POST /api/me/routines/checks/batch (sincronización offline idempotente por clientId) */
export class CreateRoutineChecksBatchDto {
  constructor(public readonly checks: BatchRoutineCheckItemInput[]) {}

  static fromBody(body: any): CreateRoutineChecksBatchDto {
    const rawChecks = body?.checks;
    if (
      !Array.isArray(rawChecks) ||
      rawChecks.length === 0 ||
      rawChecks.length > MAX_BATCH_CHECKS
    ) {
      throw HttpError.validation([
        `checks: debe ser una lista de entre 1 y ${MAX_BATCH_CHECKS} checks`,
      ]);
    }

    const errors: string[] = [];
    const parsed: BatchRoutineCheckItemInput[] = [];
    const maxAllowedTime = Date.now() + MAX_FUTURE_SKEW_MS;

    rawChecks.forEach((raw, index) => {
      const prefix = `checks[${index}]`;
      const item = raw as Record<string, unknown> | null | undefined;

      const rawClientId = typeof item?.clientId === 'string' ? item.clientId.trim() : '';
      if (rawClientId.length === 0 || rawClientId.length > MAX_CLIENT_ID_LENGTH) {
        errors.push(`${prefix}.clientId: debe ser texto de 1 a ${MAX_CLIENT_ID_LENGTH} caracteres`);
      }

      const routineDayId = item?.routineDayId;
      if (!isUuid(routineDayId)) {
        errors.push(`${prefix}.routineDayId: debe ser un UUID válido`);
      }

      let routineExerciseId: string | null = null;
      if (item?.routineExerciseId !== undefined && item?.routineExerciseId !== null) {
        if (isUuid(item.routineExerciseId)) {
          routineExerciseId = item.routineExerciseId;
        } else {
          errors.push(`${prefix}.routineExerciseId: debe ser un UUID válido`);
        }
      }

      let completedAt: Date | undefined;
      if (
        item?.completedAt !== undefined &&
        item?.completedAt !== null &&
        item?.completedAt !== ''
      ) {
        if (typeof item.completedAt !== 'string') {
          errors.push(`${prefix}.completedAt: debe ser una fecha ISO válida`);
        } else {
          const parsedDate = new Date(item.completedAt);
          if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() > maxAllowedTime) {
            errors.push(`${prefix}.completedAt: debe ser una fecha ISO válida no futura`);
          } else {
            completedAt = parsedDate;
          }
        }
      }

      parsed.push({
        clientId: rawClientId,
        routineDayId: typeof routineDayId === 'string' ? routineDayId : '',
        routineExerciseId,
        ...(completedAt ? { completedAt } : {}),
      });
    });

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreateRoutineChecksBatchDto(parsed);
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

// ── Entrada (entrenador) ──

export interface RoutineExerciseInput {
  /** Id de la fila que ya existe: al editar, conserva los checks del alumno. */
  id?: string;
  exerciseExternalId: string;
  order: number;
  sets: number;
  reps: string;
  restSec: number | null;
  weightKg: number | null;
  notes: string | null;
}

export interface RoutineDayInput {
  id?: string;
  order: number;
  dayOfWeek: number | null;
  title: string;
  exercises: RoutineExerciseInput[];
}

function parseOptionalNullableText(
  value: unknown,
  field: string,
  maxLength: number,
  errors: string[],
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    errors.push(`${field}: debe ser texto`);
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) {
    errors.push(`${field}: máximo ${maxLength} caracteres`);
    return undefined;
  }
  return trimmed;
}

function parseOptionalId(value: unknown, field: string, errors: string[]): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isUuid(value)) {
    errors.push(`${field}: debe ser un UUID válido`);
    return undefined;
  }
  return value;
}

function parseRoutineExercises(
  rawExercises: unknown,
  dayIndex: number,
  errors: string[],
): RoutineExerciseInput[] {
  if (!Array.isArray(rawExercises) || rawExercises.length === 0) {
    errors.push(`days[${dayIndex}].exercises: debe incluir al menos un ejercicio`);
    return [];
  }

  const parsed: RoutineExerciseInput[] = [];
  rawExercises.forEach((raw, exIndex) => {
    const prefix = `days[${dayIndex}].exercises[${exIndex}]`;
    const item = raw as Record<string, unknown> | null | undefined;

    const exerciseExternalId = isNonEmptyString(item?.exerciseExternalId)
      ? item.exerciseExternalId.trim()
      : '';
    if (!exerciseExternalId || exerciseExternalId.length > MAX_EXERCISE_ID_LENGTH) {
      errors.push(`${prefix}.exerciseExternalId: es obligatorio`);
    }

    let order = exIndex + 1;
    if (item?.order !== undefined) {
      if (Number.isInteger(item.order) && (item.order as number) >= 1) {
        order = item.order as number;
      } else {
        errors.push(`${prefix}.order: debe ser un entero mayor o igual a 1`);
      }
    }

    const sets = item?.sets;
    if (!Number.isInteger(sets) || (sets as number) < 1 || (sets as number) > MAX_SETS) {
      errors.push(`${prefix}.sets: debe ser un entero entre 1 y ${MAX_SETS}`);
    }

    const reps = isNonEmptyString(item?.reps) ? item.reps.trim() : '';
    if (!reps || reps.length > MAX_REPS_LENGTH) {
      errors.push(`${prefix}.reps: es obligatorio (máximo ${MAX_REPS_LENGTH} caracteres)`);
    }

    let restSec: number | null = null;
    if (item?.restSec !== undefined && item?.restSec !== null) {
      if (
        Number.isInteger(item.restSec) &&
        (item.restSec as number) >= 0 &&
        (item.restSec as number) <= MAX_REST_SEC
      ) {
        restSec = item.restSec as number;
      } else {
        errors.push(`${prefix}.restSec: debe ser un entero entre 0 y ${MAX_REST_SEC}`);
      }
    }

    let weightKg: number | null = null;
    if (item?.weightKg !== undefined && item?.weightKg !== null) {
      if (
        typeof item.weightKg === 'number' &&
        Number.isFinite(item.weightKg) &&
        item.weightKg >= 0 &&
        item.weightKg <= MAX_WEIGHT_KG
      ) {
        weightKg = item.weightKg;
      } else {
        errors.push(`${prefix}.weightKg: debe ser un número entre 0 y ${MAX_WEIGHT_KG}`);
      }
    }

    const notes = parseOptionalNullableText(
      item?.notes,
      `${prefix}.notes`,
      MAX_NOTES_LENGTH,
      errors,
    );

    const id = parseOptionalId(item?.id, `${prefix}.id`, errors);

    parsed.push({
      ...(id && { id }),
      exerciseExternalId,
      order,
      sets: Number.isInteger(sets) ? (sets as number) : 0,
      reps,
      restSec,
      weightKg,
      notes: notes ?? null,
    });
  });

  return parsed;
}

function parseRoutineDays(rawDays: unknown, errors: string[]): RoutineDayInput[] {
  if (!Array.isArray(rawDays) || rawDays.length === 0) {
    errors.push('days: debe incluir al menos un día');
    return [];
  }

  const seenOrders = new Set<number>();
  const parsed: RoutineDayInput[] = [];

  rawDays.forEach((raw, dayIndex) => {
    const prefix = `days[${dayIndex}]`;
    const item = raw as Record<string, unknown> | null | undefined;

    const title = isNonEmptyString(item?.title) ? item.title.trim() : '';
    if (!title || title.length > MAX_NAME_LENGTH) {
      errors.push(`${prefix}.title: es obligatorio (máximo ${MAX_NAME_LENGTH} caracteres)`);
    }

    let order = dayIndex + 1;
    if (item?.order !== undefined) {
      if (Number.isInteger(item.order) && (item.order as number) >= 1) {
        order = item.order as number;
      } else {
        errors.push(`${prefix}.order: debe ser un entero mayor o igual a 1`);
      }
    }
    if (seenOrders.has(order)) {
      errors.push(`${prefix}.order: orden de día duplicado (${order})`);
    } else {
      seenOrders.add(order);
    }

    let dayOfWeek: number | null = null;
    if (item?.dayOfWeek !== undefined && item?.dayOfWeek !== null) {
      if (isDayOfWeek(item.dayOfWeek)) {
        dayOfWeek = item.dayOfWeek;
      } else {
        errors.push(`${prefix}.dayOfWeek: debe ser un número del 0 al 6`);
      }
    }

    const exercises = parseRoutineExercises(item?.exercises, dayIndex, errors);

    const id = parseOptionalId(item?.id, `${prefix}.id`, errors);

    parsed.push({ ...(id && { id }), order, dayOfWeek, title, exercises });
  });

  return parsed;
}

/** GET /api/trainer/routines?memberId=<uuid>&active=true|false */
export class ListTrainerRoutinesQueryDto {
  constructor(
    public readonly memberId?: string,
    public readonly active?: boolean,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListTrainerRoutinesQueryDto {
    const errors: string[] = [];
    let memberId: string | undefined;
    let active: boolean | undefined;

    if (query.memberId !== undefined && query.memberId !== '') {
      if (isUuid(query.memberId)) memberId = query.memberId;
      else errors.push('memberId: debe ser un UUID válido');
    }

    if (query.active !== undefined && query.active !== '') {
      if (query.active === 'true' || query.active === true) active = true;
      else if (query.active === 'false' || query.active === false) active = false;
      else errors.push('active: debe ser true o false');
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new ListTrainerRoutinesQueryDto(memberId, active);
  }
}

/** POST /api/trainer/routines */
export class CreateTrainerRoutineDto {
  constructor(
    public readonly memberId: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly startDate: Date | undefined,
    public readonly endDate: Date | null,
    public readonly active: boolean,
    public readonly days: RoutineDayInput[],
  ) {}

  static fromBody(body: any): CreateTrainerRoutineDto {
    const errors: string[] = [];

    const memberId = body?.memberId;
    if (!isUuid(memberId)) errors.push('memberId: debe ser un UUID válido');

    const name = isNonEmptyString(body?.name) ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME_LENGTH) {
      errors.push(`name: es obligatorio (máximo ${MAX_NAME_LENGTH} caracteres)`);
    }

    const description =
      parseOptionalNullableText(body?.description, 'description', MAX_DESCRIPTION_LENGTH, errors) ??
      null;

    let startDate: Date | undefined;
    if (body?.startDate !== undefined && body?.startDate !== null && body?.startDate !== '') {
      startDate = parseDateOnly(body.startDate) ?? undefined;
      if (!startDate) errors.push('startDate: formato YYYY-MM-DD');
    }

    let endDate: Date | null = null;
    if (body?.endDate !== undefined && body?.endDate !== null && body?.endDate !== '') {
      const parsedEnd = parseDateOnly(body.endDate);
      if (!parsedEnd) errors.push('endDate: formato YYYY-MM-DD');
      else endDate = parsedEnd;
    }

    if (startDate && endDate && endDate < startDate) {
      errors.push('endDate: no puede ser anterior a startDate');
    }

    let active = true;
    if (body?.active !== undefined) {
      if (typeof body.active === 'boolean') active = body.active;
      else errors.push('active: debe ser booleano');
    }

    const days = parseRoutineDays(body?.days, errors);

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreateTrainerRoutineDto(
      memberId,
      name,
      description,
      startDate,
      endDate,
      active,
      days,
    );
  }
}

/** PUT /api/trainer/routines/:id */
export class UpdateTrainerRoutineDto {
  constructor(
    public readonly name?: string,
    public readonly description?: string | null,
    public readonly startDate?: Date,
    public readonly endDate?: Date | null,
    public readonly active?: boolean,
    public readonly days?: RoutineDayInput[],
  ) {}

  static fromBody(body: any): UpdateTrainerRoutineDto {
    const errors: string[] = [];

    let name: string | undefined;
    if (body?.name !== undefined) {
      const trimmed = isNonEmptyString(body.name) ? body.name.trim() : '';
      if (!trimmed || trimmed.length > MAX_NAME_LENGTH) {
        errors.push(`name: debe ser texto no vacío (máximo ${MAX_NAME_LENGTH} caracteres)`);
      } else {
        name = trimmed;
      }
    }

    const description = parseOptionalNullableText(
      body?.description,
      'description',
      MAX_DESCRIPTION_LENGTH,
      errors,
    );

    let startDate: Date | undefined;
    if (body?.startDate !== undefined) {
      const parsed = parseDateOnly(body.startDate);
      if (!parsed) errors.push('startDate: formato YYYY-MM-DD');
      else startDate = parsed;
    }

    let endDate: Date | null | undefined;
    if (body?.endDate !== undefined) {
      if (body.endDate === null || body.endDate === '') {
        endDate = null;
      } else {
        const parsed = parseDateOnly(body.endDate);
        if (!parsed) errors.push('endDate: formato YYYY-MM-DD');
        else endDate = parsed;
      }
    }

    if (startDate && endDate && endDate < startDate) {
      errors.push('endDate: no puede ser anterior a startDate');
    }

    let active: boolean | undefined;
    if (body?.active !== undefined) {
      if (typeof body.active === 'boolean') active = body.active;
      else errors.push('active: debe ser booleano');
    }

    let days: RoutineDayInput[] | undefined;
    if (body?.days !== undefined) {
      days = parseRoutineDays(body.days, errors);
    }

    const hasAnyField =
      body?.name !== undefined ||
      body?.description !== undefined ||
      body?.startDate !== undefined ||
      body?.endDate !== undefined ||
      body?.active !== undefined ||
      body?.days !== undefined;

    if (!hasAnyField) {
      errors.push('Debe enviar al menos un campo para actualizar');
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new UpdateTrainerRoutineDto(name, description, startDate, endDate, active, days);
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
    public readonly instructions: string[],
    /** Nombre en inglés, solo si `name` está traducido. */
    public readonly originalName: string | null,
  ) {}

  static fromEntity(e: ExerciseCache): ExerciseInfoResponseDto {
    const name = translateName(e.externalId, e.name);
    return new ExerciseInfoResponseDto(
      e.externalId,
      name,
      e.gifUrl,
      e.targetMuscles,
      e.bodyParts,
      e.equipments,
      e.secondaryMuscles,
      translateSteps(e.instructions),
      name === e.name ? null : e.name,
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

export class TrainerRoutineResponseDto {
  constructor(
    public readonly id: string,
    public readonly memberId: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly startDate: string,
    public readonly endDate: string | null,
    public readonly active: boolean,
    public readonly days: RoutineDayResponseDto[],
  ) {}

  static fromEntity(e: RoutineWithDays): TrainerRoutineResponseDto {
    return new TrainerRoutineResponseDto(
      e.id,
      e.memberId,
      e.name,
      e.description,
      dateOnly(e.startDate),
      e.endDate ? dateOnly(e.endDate) : null,
      e.active,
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
        ? {
            id: e.routineExercise.id,
            name: translateName(
              e.routineExercise.exercise.externalId,
              e.routineExercise.exercise.name,
            ),
          }
        : null,
    );
  }
}

export class BatchRoutineChecksResponseDto {
  constructor(
    public readonly items: RoutineCheckResponseDto[],
    public readonly createdCount: number,
    public readonly existingCount: number,
  ) {}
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
