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

export interface SearchExternalExercisesParams {
  search?: string;
  bodyPart?: string;
  equipment?: string;
  target?: string;
  offset: number;
  limit: number;
}

export interface ExternalExerciseListResult {
  items: ExternalExercise[];
  total: number;
}

export interface ExternalExerciseFilters {
  bodyParts: string[];
  equipments: string[];
  targetMuscles: string[];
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

/**
 * Extrae una lista ordenada y sin duplicados desde endpoints de taxonomía de ExerciseDB
 * (soporta tanto `["chest", ...]` como `[{ name: "chest" }, ...]`, envueltos o no en `{ data }`).
 */
export function parseTaxonomyList(payload: unknown): string[] {
  const unwrapped =
    typeof payload === 'object' && payload !== null && 'data' in payload
      ? (payload as { data: unknown }).data
      : payload;

  if (!Array.isArray(unwrapped)) {
    throw new ExerciseDbError('Respuesta inválida de ExerciseDB: se esperaba una lista');
  }

  const values = new Set<string>();
  for (const entry of unwrapped) {
    if (isNonEmptyString(entry)) {
      values.add(entry.trim().toLowerCase());
    } else if (
      typeof entry === 'object' &&
      entry !== null &&
      isNonEmptyString((entry as { name?: unknown }).name)
    ) {
      values.add((entry as { name: string }).name.trim().toLowerCase());
    } else {
      throw new ExerciseDbError('Respuesta inválida de ExerciseDB: ítem de filtro inválido');
    }
  }

  return [...values].sort((a, b) => a.localeCompare(b));
}

export class ExerciseDbClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string = env.EXERCISEDB_BASE_URL,
    private readonly timeoutMs: number = EXERCISES_CONFIG.HTTP_TIMEOUT_MS,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async searchExercises(
    params: SearchExternalExercisesParams,
  ): Promise<ExternalExerciseListResult> {
    const hasCategoryFilter = Boolean(params.bodyPart || params.equipment || params.target);
    const path = hasCategoryFilter ? '/exercises/filter' : '/exercises';
    const url = new URL(`${this.baseUrl}${path}`);

    url.searchParams.set('offset', String(params.offset));
    url.searchParams.set('limit', String(params.limit));
    if (params.search) url.searchParams.set('search', params.search);
    if (params.bodyPart) url.searchParams.set('bodyParts', params.bodyPart);
    if (params.equipment) url.searchParams.set('equipment', params.equipment);
    if (params.target) url.searchParams.set('muscles', params.target);

    const payload = await this.getJson(url.toString());
    if (!payload.found) {
      return { items: [], total: 0 };
    }

    const body = payload.data;
    const rawItems =
      typeof body === 'object' && body !== null && 'data' in body
        ? (body as { data: unknown }).data
        : body;

    if (!Array.isArray(rawItems)) {
      throw new ExerciseDbError('Respuesta inválida de ExerciseDB: data no es un arreglo');
    }

    const items = rawItems.map(parseExternalExercise);
    const metadata =
      typeof body === 'object' && body !== null && 'metadata' in body
        ? (body as { metadata?: { totalExercises?: unknown } }).metadata
        : undefined;

    const total =
      typeof metadata?.totalExercises === 'number' && metadata.totalExercises >= 0
        ? metadata.totalExercises
        : params.offset + items.length;

    return { items, total };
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

  async getFilters(): Promise<ExternalExerciseFilters> {
    const [bodyPartsRes, equipmentsRes, musclesRes] = await Promise.all([
      this.getJson(`${this.baseUrl}/bodyparts`),
      this.getJson(`${this.baseUrl}/equipments`),
      this.getJson(`${this.baseUrl}/muscles`),
    ]);

    if (!bodyPartsRes.found || !equipmentsRes.found || !musclesRes.found) {
      throw new ExerciseDbError('Endpoints de filtros no disponibles en ExerciseDB', 404);
    }

    return {
      bodyParts: parseTaxonomyList(bodyPartsRes.data),
      equipments: parseTaxonomyList(equipmentsRes.data),
      targetMuscles: parseTaxonomyList(musclesRes.data),
    };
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
