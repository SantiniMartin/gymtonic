import { bodyMassIndex } from '../../lib/body-metrics.js';
import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';

export const WEIGHT_KG_RANGE = { min: 20, max: 300 } as const;
export const HEIGHT_CM_RANGE = { min: 50, max: 250 } as const;
const MAX_NOTES_LENGTH = 500;
const MIN_BIRTH_YEAR = 1900;

type Range = { readonly min: number; readonly max: number };

/** "YYYY-MM-DD" → Date a medianoche UTC. Devuelve null si el texto no es una fecha real. */
export function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === value ? date : null;
}

/** Hoy a medianoche UTC. */
export function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Valida una medida opcional (peso o altura). Si no viene, queda en null. */
function readMeasure(
  value: unknown,
  field: string,
  range: Range,
  unit: string,
  errors: string[],
): number | null {
  if (value === undefined || value === null) return null;

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < range.min ||
    value > range.max
  ) {
    errors.push(`${field}: debe ser un número entre ${range.min} y ${range.max} ${unit}`);
    return null;
  }
  return value;
}

function readNotes(value: unknown, errors: string[]): string | null {
  if (value === undefined || value === null) return null;

  if (typeof value !== 'string' || value.trim().length > MAX_NOTES_LENGTH) {
    errors.push(`notes: debe ser texto de hasta ${MAX_NOTES_LENGTH} caracteres`);
    return null;
  }
  return value.trim() || null;
}

/** Fecha opcional de un registro: formato YYYY-MM-DD y no futura. */
function readOptionalDate(value: unknown, errors: string[]): Date | undefined {
  if (value === undefined || value === null) return undefined;

  const date = parseDateOnly(value);
  if (!date) {
    errors.push('date: formato YYYY-MM-DD');
    return undefined;
  }
  if (date > todayUtc()) {
    errors.push('date: no puede ser una fecha futura');
    return undefined;
  }
  return date;
}

interface ProgressData {
  date?: Date;
  weightKg: number | null;
  heightCm: number | null;
  notes: string | null;
}

/** Valida el body del alta y de la edición (el PUT reemplaza el registro completo). */
function parseProgressBody(body: any): ProgressData {
  const errors: string[] = [];

  const weightKg = readMeasure(body?.weightKg, 'weightKg', WEIGHT_KG_RANGE, 'kg', errors);
  const heightCm = readMeasure(body?.heightCm, 'heightCm', HEIGHT_CM_RANGE, 'cm', errors);
  const date = readOptionalDate(body?.date, errors);
  const notes = readNotes(body?.notes, errors);

  if (errors.length === 0 && weightKg === null && heightCm === null) {
    errors.push('weightKg / heightCm: hay que informar al menos uno');
  }

  if (errors.length > 0) throw HttpError.validation(errors);
  return { date, weightKg, heightCm, notes };
}

// ── Entrada ──

/** GET /api/me/progress?from=YYYY-MM-DD&to=YYYY-MM-DD */
export class ListProgressQueryDto {
  constructor(
    public readonly from?: Date,
    public readonly to?: Date,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListProgressQueryDto {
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
    return new ListProgressQueryDto(from, to);
  }
}

/** POST /api/me/progress */
export class CreateProgressEntryDto {
  constructor(
    public readonly date: Date,
    public readonly weightKg: number | null,
    public readonly heightCm: number | null,
    public readonly notes: string | null,
  ) {}

  static fromBody(body: any): CreateProgressEntryDto {
    const data = parseProgressBody(body);
    return new CreateProgressEntryDto(
      data.date ?? todayUtc(),
      data.weightKg,
      data.heightCm,
      data.notes,
    );
  }
}

/** PUT /api/me/progress/:id (si no viene `date`, el registro conserva la suya) */
export class UpdateProgressEntryDto {
  constructor(
    public readonly date: Date | undefined,
    public readonly weightKg: number | null,
    public readonly heightCm: number | null,
    public readonly notes: string | null,
  ) {}

  static fromBody(body: any): UpdateProgressEntryDto {
    const data = parseProgressBody(body);
    return new UpdateProgressEntryDto(data.date, data.weightKg, data.heightCm, data.notes);
  }
}

/** Parámetro :id de las rutas /api/me/progress/:id */
export class ProgressIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): ProgressIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new ProgressIdParamsDto(params.id);
  }
}

/** PATCH /api/me/profile (por ahora solo la fecha de nacimiento; null la borra) */
export class UpdateProfileDto {
  constructor(public readonly birthDate: Date | null) {}

  static fromBody(body: any): UpdateProfileDto {
    if (body?.birthDate === undefined) {
      throw HttpError.validation(['birthDate: es obligatorio (YYYY-MM-DD, o null para borrarla)']);
    }
    if (body.birthDate === null) return new UpdateProfileDto(null);

    const date = parseDateOnly(body.birthDate);
    if (!date) throw HttpError.validation(['birthDate: formato YYYY-MM-DD']);
    if (date > todayUtc() || date.getUTCFullYear() < MIN_BIRTH_YEAR) {
      throw HttpError.validation(['birthDate: no es una fecha de nacimiento posible']);
    }
    return new UpdateProfileDto(date);
  }
}

// ── Salida ──

export interface ProgressEntity {
  id: string;
  date: Date;
  weightKg: { toNumber(): number } | null;
  heightCm: { toNumber(): number } | null;
  age: number | null;
  notes: string | null;
}

export class ProgressEntryResponseDto {
  constructor(
    public readonly id: string,
    public readonly date: string,
    public readonly weightKg: number | null,
    public readonly heightCm: number | null,
    public readonly age: number | null,
    public readonly bmi: number | null,
    public readonly notes: string | null,
  ) {}

  static fromEntity(e: ProgressEntity): ProgressEntryResponseDto {
    const weightKg = e.weightKg?.toNumber() ?? null;
    const heightCm = e.heightCm?.toNumber() ?? null;

    return new ProgressEntryResponseDto(
      e.id,
      dateOnly(e.date),
      weightKg,
      heightCm,
      e.age,
      bodyMassIndex(weightKg, heightCm),
      e.notes,
    );
  }
}

export class ProfileResponseDto {
  constructor(public readonly birthDate: string | null) {}

  static fromBirthDate(birthDate: Date | null): ProfileResponseDto {
    return new ProfileResponseDto(birthDate ? dateOnly(birthDate) : null);
  }
}
