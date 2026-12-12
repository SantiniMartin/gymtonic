import { env } from '../../config/env.js';
import { EXERCISES_CONFIG } from '../../config/exercises.js';
import { isNonEmptyString } from '../../lib/validators.js';

/** Ejercicio validado proveniente de ExerciseDB listo para persistir en `ExerciseCache`. */
export interface ExternalExercise {
  externalId: string;
  name: string;
  gifUrl: string | null;
  targetMuscles: string[];
  bodyParts: string[];
  equipments: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

/** Una página del catálogo completo; `nextCursor` es `null` en la última. */
export interface ExternalExercisePage {
  items: ExternalExercise[];
  total: number;
  nextCursor: string | null;
}

/** Error de red, timeout, status no exitoso o formato inesperado de ExerciseDB. */
export class ExerciseDbError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'ExerciseDbError';
  }
}

function toStringArray(value: unknown, normalizeLower = false): string[] {
  const rawList = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  const result: string[] = [];
  for (const item of rawList) {
    if (isNonEmptyString(item)) {
      const cleaned = normalizeLower ? item.trim().toLowerCase() : item.trim();
      if (!result.includes(cleaned)) result.push(cleaned);
    }
  }
  return result;
}

/**
 * Valida que un objeto crudo de ExerciseDB contenga los campos obligatorios
 * (`exerciseId`/`id` y `name`) y normaliza sus listas antes de guardarlo en caché.
 */
export function parseExternalExercise(raw: unknown): ExternalExercise {
  if (typeof raw !== 'object' || raw === null) {
    throw new ExerciseDbError('Respuesta inválida de ExerciseDB: se esperaba un objeto');
  }

  const record = raw as Record<string, unknown>;
  const rawId = record.exerciseId ?? record.id;

  if (!isNonEmptyString(rawId)) {
    throw new ExerciseDbError('Respuesta inválida de ExerciseDB: falta exerciseId');
  }
  if (!isNonEmptyString(record.name)) {
    throw new ExerciseDbError(`Respuesta inválida de ExerciseDB: falta name en ${rawId}`);
  }

  const gifUrl = isNonEmptyString(record.gifUrl) ? record.gifUrl.trim() : null;

  return {
    externalId: rawId.trim(),
    name: record.name.trim(),
    gifUrl,
    targetMuscles: toStringArray(record.targetMuscles ?? record.target, true),
    bodyParts: toStringArray(record.bodyParts ?? record.bodyPart, true),
    equipments: toStringArray(record.equipments ?? record.equipment, true),
    secondaryMuscles: toStringArray(record.secondaryMuscles, true),
    instructions: toStringArray(record.instructions, false),
  };
}

export class ExerciseDbClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string = env.EXERCISEDB_BASE_URL,
    private readonly timeoutMs: number = EXERCISES_CONFIG.HTTP_TIMEOUT_MS,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  /**
   * Recorre el catálogo completo. `oss.exercisedb.dev` pagina por cursor (`after`), no por
   * offset, y devuelve como mucho 25 ejercicios por pedido.
   */
  async listExercises(after?: string | null): Promise<ExternalExercisePage> {
    const url = new URL(`${this.baseUrl}/exercises`);
    url.searchParams.set('limit', String(EXERCISES_CONFIG.SYNC_PAGE_SIZE));
    if (after) url.searchParams.set('after', after);

    const payload = await this.getJson(url.toString());
    if (!payload.found) {
      throw new ExerciseDbError('El listado de ExerciseDB no está disponible', 404);
    }

    const body = payload.data as {
      data?: unknown;
      meta?: { total?: unknown; hasNextPage?: unknown; nextCursor?: unknown };
    } | null;
    if (!Array.isArray(body?.data)) {
      throw new ExerciseDbError('Respuesta inválida de ExerciseDB: data no es un arreglo');
    }

    const items = body.data.map(parseExternalExercise);
    const { total, hasNextPage, nextCursor } = body.meta ?? {};

    return {
      items,
      total: typeof total === 'number' ? total : items.length,
      nextCursor: hasNextPage === true && isNonEmptyString(nextCursor) ? nextCursor : null,
    };
  }

  async getExerciseById(externalId: string): Promise<ExternalExercise | null> {
    const url = `${this.baseUrl}/exercises/${encodeURIComponent(externalId)}`;
    const payload = await this.getJson(url);
    if (!payload.found) return null;

    const body = payload.data;
    const rawExercise =
      typeof body === 'object' && body !== null && 'data' in body
        ? (body as { data: unknown }).data
        : body;

    if (rawExercise === null || rawExercise === undefined) return null;
    return parseExternalExercise(rawExercise);
  }

  private async getJson(url: string): Promise<{ found: true; data: unknown } | { found: false }> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'error desconocido';
      throw new ExerciseDbError(`No se pudo conectar con ExerciseDB: ${reason}`);
    }

    if (response.status === 404) {
      return { found: false };
    }

    if (!response.ok) {
      throw new ExerciseDbError(
        `ExerciseDB respondió con estado ${response.status}`,
        response.status,
      );
    }

    try {
      const data: unknown = await response.json();
      return { found: true, data };
    } catch {
      throw new ExerciseDbError('ExerciseDB devolvió un JSON inválido');
    }
  }
}

export const exerciseDbClient = new ExerciseDbClient();
