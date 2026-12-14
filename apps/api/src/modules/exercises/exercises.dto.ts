import type { ExerciseCache } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isNonEmptyString } from '../../lib/validators.js';
import { translateName, translateSteps } from './i18n/translate.js';

function parseOptionalQueryString(
  query: Record<string, unknown>,
  field: string,
  errors: string[],
  lowercase = false,
): string | undefined {
  const raw = query[field];
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string') {
    errors.push(`${field}: debe ser un texto`);
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return lowercase ? trimmed.toLowerCase() : trimmed;
}

// ───────────────────────── DTOs de entrada ─────────────────────────

/** GET /api/exercises?search=&bodyPart=&equipment=&target=&page=&pageSize= */
export class ListExercisesQueryDto {
  constructor(
    public readonly search: string | undefined,
    public readonly bodyPart: string | undefined,
    public readonly equipment: string | undefined,
    public readonly target: string | undefined,
    public readonly pagination: PaginationDto,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListExercisesQueryDto {
    const errors: string[] = [];

    const search = parseOptionalQueryString(query, 'search', errors, false);
    const bodyPart = parseOptionalQueryString(query, 'bodyPart', errors, true);
    const equipment = parseOptionalQueryString(query, 'equipment', errors, true);
    const target = parseOptionalQueryString(query, 'target', errors, true);

    let pagination: PaginationDto | undefined;
    try {
      pagination = PaginationDto.fromQuery(query);
    } catch (err) {
      if (err instanceof HttpError && err.details) {
        errors.push(...err.details);
      } else {
        throw err;
      }
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new ListExercisesQueryDto(search, bodyPart, equipment, target, pagination!);
  }
}

/** Parámetro :externalId de GET /api/exercises/:externalId */
export class ExerciseExternalIdParamsDto {
  constructor(public readonly externalId: string) {}

  static fromParams(params: Record<string, unknown>): ExerciseExternalIdParamsDto {
    const raw = params.externalId;
    if (!isNonEmptyString(raw) || raw.trim().length > 64 || /[\s/]/.test(raw.trim())) {
      throw HttpError.validation(['externalId: debe ser un identificador válido']);
    }
    return new ExerciseExternalIdParamsDto(raw.trim());
  }
}

// ───────────────────────── DTOs de salida ──────────────────────────

export class ExerciseResponseDto {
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

  static fromEntity(entity: ExerciseCache): ExerciseResponseDto {
    const name = translateName(entity.externalId, entity.name);

    return new ExerciseResponseDto(
      entity.externalId,
      name,
      entity.gifUrl,
      entity.targetMuscles,
      entity.bodyParts,
      entity.equipments,
      entity.secondaryMuscles,
      translateSteps(entity.instructions),
      name === entity.name ? null : entity.name,
    );
  }
}

export class ExerciseFiltersResponseDto {
  constructor(
    public readonly bodyParts: string[],
    public readonly equipments: string[],
    public readonly targetMuscles: string[],
  ) {}
}
