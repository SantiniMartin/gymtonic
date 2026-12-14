import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convierte "2026-11-30" o una fecha ISO completa en Date.
 * Si viene solo el día: `from` toma el inicio del día y `to` el final.
 * Si la fecha es inválida, devuelve un Date inválido.
 */
function parseDate(value: string, isEnd: boolean): Date {
  if (DATE_ONLY.test(value)) {
    return new Date(isEnd ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

// ── Entrada ──

/** GET /api/trainer/shifts?from=&to= (sin filtros devuelve todos los turnos) */
export class ListShiftsQueryDto {
  constructor(
    public readonly from: Date | undefined,
    public readonly to: Date | undefined,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListShiftsQueryDto {
    const errors: string[] = [];

    // Un filtro vacío (?from=) se trata como "no enviado".
    const fromRaw = typeof query.from === 'string' ? query.from.trim() : '';
    const toRaw = typeof query.to === 'string' ? query.to.trim() : '';

    const from = fromRaw ? parseDate(fromRaw, false) : undefined;
    const to = toRaw ? parseDate(toRaw, true) : undefined;

    if (from && Number.isNaN(from.getTime())) {
      errors.push('from: debe ser una fecha válida (YYYY-MM-DD o ISO 8601)');
    }
    if (to && Number.isNaN(to.getTime())) {
      errors.push('to: debe ser una fecha válida (YYYY-MM-DD o ISO 8601)');
    }
    if (from && to && from > to) errors.push('from: no puede ser posterior a to');

    if (errors.length > 0) throw HttpError.validation(errors);

    return new ListShiftsQueryDto(from, to);
  }
}

/** GET /api/admin/shifts?trainerId=&from=&to= — turnos de un entrenador. */
export class AdminListShiftsQueryDto {
  constructor(
    public readonly trainerId: string,
    public readonly range: ListShiftsQueryDto,
  ) {}

  static fromQuery(query: Record<string, unknown>): AdminListShiftsQueryDto {
    if (!isUuid(query.trainerId)) {
      throw HttpError.validation(['trainerId: debe ser un UUID válido']);
    }
    return new AdminListShiftsQueryDto(query.trainerId, ListShiftsQueryDto.fromQuery(query));
  }
}

/** Parámetro :id de PUT /api/admin/shifts/:id */
export class ShiftIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): ShiftIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new ShiftIdParamsDto(params.id);
  }
}

/** Convierte un campo del body en Date: texto ISO 8601 válido y que no sea futuro. */
function parseBodyDate(field: string, value: unknown, errors: string[]): Date | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || Number.isNaN(new Date(value).getTime())) {
    errors.push(`${field}: debe ser una fecha y hora válida (ISO 8601)`);
    return undefined;
  }
  const date = new Date(value);
  if (date > new Date()) {
    errors.push(`${field}: no puede ser una fecha futura`);
    return undefined;
  }
  return date;
}

const MAX_NOTE = 300;

/** PUT /api/admin/shifts/:id — corrección de un turno (checkIn y/o checkOut). */
export class UpdateShiftDto {
  constructor(
    public readonly checkIn: Date | undefined,
    public readonly checkOut: Date | undefined,
    /** Motivo de la corrección: queda en la auditoría. */
    public readonly note: string | undefined,
  ) {}

  static fromBody(body: unknown): UpdateShiftDto {
    const data = (body ?? {}) as Record<string, unknown>;
    const errors: string[] = [];

    const checkIn = parseBodyDate('checkIn', data.checkIn, errors);
    const checkOut = parseBodyDate('checkOut', data.checkOut, errors);

    if (data.checkIn === undefined && data.checkOut === undefined) {
      errors.push('Enviá al menos uno de los campos: checkIn, checkOut');
    }
    const note = typeof data.note === 'string' ? data.note.trim() : data.note;
    if (note !== undefined && (typeof note !== 'string' || note.length > MAX_NOTE)) {
      errors.push(`note: debe ser un texto de hasta ${MAX_NOTE} caracteres`);
    }
    if (errors.length > 0) throw HttpError.validation(errors);

    return new UpdateShiftDto(checkIn, checkOut, (note as string | undefined) || undefined);
  }
}

const MAX_SHIFT_HOURS = 24;

/** POST /api/admin/shifts — alta de un turno que el entrenador no fichó. */
export class CreateShiftDto {
  constructor(
    public readonly trainerId: string,
    public readonly checkIn: Date,
    public readonly checkOut: Date,
    /** Motivo del alta: queda en la auditoría. */
    public readonly note: string,
  ) {}

  static fromBody(body: unknown): CreateShiftDto {
    const data = (body ?? {}) as Record<string, unknown>;
    const errors: string[] = [];

    if (!isUuid(data.trainerId)) errors.push('trainerId: debe ser un UUID válido');
    for (const field of ['checkIn', 'checkOut'] as const) {
      if (data[field] === undefined) errors.push(`${field}: es obligatorio`);
    }
    const checkIn = parseBodyDate('checkIn', data.checkIn, errors);
    const checkOut = parseBodyDate('checkOut', data.checkOut, errors);

    if (checkIn && checkOut) {
      if (checkOut <= checkIn) {
        errors.push('checkOut: debe ser posterior a checkIn');
      } else if (checkOut.getTime() - checkIn.getTime() > MAX_SHIFT_HOURS * 3_600_000) {
        errors.push(`checkOut: el turno no puede durar más de ${MAX_SHIFT_HOURS} horas`);
      }
    }
    const note = typeof data.note === 'string' ? data.note.trim() : '';
    if (!note || note.length > MAX_NOTE) {
      errors.push(`note: es obligatorio y admite hasta ${MAX_NOTE} caracteres`);
    }
    if (errors.length > 0) throw HttpError.validation(errors);

    return new CreateShiftDto(data.trainerId as string, checkIn!, checkOut!, note);
  }
}

// ── Lo que devuelve el repository ──

export interface ShiftEntity {
  id: string;
  trainerId: string;
  checkIn: Date;
  checkOut: Date | null;
  durationMinutes: number | null;
}

// ── Salida ──

export class ShiftDto {
  constructor(
    public readonly id: string,
    public readonly trainerId: string,
    public readonly checkIn: string,
    public readonly checkOut: string | null,
    public readonly durationMinutes: number | null,
    public readonly open: boolean,
  ) {}

  static fromEntity(s: ShiftEntity): ShiftDto {
    return new ShiftDto(
      s.id,
      s.trainerId,
      s.checkIn.toISOString(),
      s.checkOut?.toISOString() ?? null,
      s.durationMinutes,
      s.checkOut === null,
    );
  }
}
