import type { Schedule } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { isDayOfWeek, isTime, isUuid } from '../../lib/validators.js';

interface ScheduleData {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

/**
 * Valida los campos de un horario y devuelve la lista de errores encontrados.
 * Acepta un prefijo opcional para listas anidadas (por ejemplo `"schedules[0]."`).
 */
export function collectScheduleErrors(body: any, prefix = ''): string[] {
  const errors: string[] = [];

  if (!isDayOfWeek(body?.dayOfWeek)) {
    errors.push(`${prefix}dayOfWeek: debe ser un número entero del 0 (domingo) al 6 (sábado)`);
  }
  if (!isTime(body?.startTime)) errors.push(`${prefix}startTime: formato HH:mm`);
  if (!isTime(body?.endTime)) errors.push(`${prefix}endTime: formato HH:mm`);
  if (errors.length === 0 && body.startTime >= body.endTime) {
    errors.push(`${prefix}endTime: debe ser posterior a startTime`);
  }

  return errors;
}

/** Valida el body del alta y de la edición (el PUT reemplaza el horario completo). */
function parseScheduleBody(body: any): ScheduleData {
  const errors = collectScheduleErrors(body);
  if (errors.length > 0) throw HttpError.validation(errors);
  return { dayOfWeek: body.dayOfWeek, startTime: body.startTime, endTime: body.endTime };
}

// ── Entrada ──

/** POST /api/me/schedules */
export class CreateScheduleDto {
  constructor(
    public readonly dayOfWeek: number,
    public readonly startTime: string,
    public readonly endTime: string,
  ) {}

  static fromBody(body: any): CreateScheduleDto {
    const data = parseScheduleBody(body);
    return new CreateScheduleDto(data.dayOfWeek, data.startTime, data.endTime);
  }
}

/** PUT /api/me/schedules/:id */
export class UpdateScheduleDto {
  constructor(
    public readonly dayOfWeek: number,
    public readonly startTime: string,
    public readonly endTime: string,
  ) {}

  static fromBody(body: any): UpdateScheduleDto {
    const data = parseScheduleBody(body);
    return new UpdateScheduleDto(data.dayOfWeek, data.startTime, data.endTime);
  }
}

/** Parámetro :id de las rutas /api/me/schedules/:id */
export class ScheduleIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): ScheduleIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new ScheduleIdParamsDto(params.id);
  }
}

// ── Salida ──

export class ScheduleResponseDto {
  constructor(
    public readonly id: string,
    public readonly dayOfWeek: number,
    public readonly startTime: string,
    public readonly endTime: string,
  ) {}

  static fromEntity(s: Schedule): ScheduleResponseDto {
    return new ScheduleResponseDto(s.id, s.dayOfWeek, s.startTime, s.endTime);
  }
}
