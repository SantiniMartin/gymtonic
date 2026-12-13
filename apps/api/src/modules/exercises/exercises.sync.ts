/**
 * Importa el catálogo completo de ExerciseDB a `ExerciseCache`, desde donde se busca y filtra.
 * Es repetible: actualiza lo que ya está y no borra nada (las rutinas apuntan a esas filas).
 */
import { EXERCISES_CONFIG } from '../../config/exercises.js';
import { logger } from '../../lib/logger.js';
import {
  ExerciseDbError,
  exerciseDbClient,
  type ExerciseDbClient,
  type ExternalExercisePage,
} from './exercisedb.client.js';
import { exerciseRepository, type ExerciseRepository } from './exercises.repository.js';

export interface SyncResult {
  imported: number;
  total: number;
}

export interface SyncDeps {
  client?: Pick<ExerciseDbClient, 'listExercises'>;
  repo?: Pick<ExerciseRepository, 'upsertMany' | 'count'>;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Errores que vale la pena reintentar: red/timeout, límite de pedidos y fallos del servidor. */
const isTransient = (err: unknown): boolean =>
  err instanceof ExerciseDbError &&
  (err.statusCode === undefined || err.statusCode === 429 || err.statusCode >= 500);

async function fetchPage(
  client: Pick<ExerciseDbClient, 'listExercises'>,
  cursor: string | null,
  sleep: (ms: number) => Promise<void>,
): Promise<ExternalExercisePage> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await client.listExercises(cursor);
    } catch (err) {
      if (!isTransient(err) || attempt >= EXERCISES_CONFIG.SYNC_MAX_ATTEMPTS) throw err;
      const delayMs = EXERCISES_CONFIG.SYNC_RETRY_BASE_MS * 2 ** (attempt - 1);
      logger.warn({ err, attempt, delayMs }, 'ExerciseDB falló al importar; reintentando');
      await sleep(delayMs);
    }
  }
}

export async function syncExercises({
  client = exerciseDbClient,
  repo = exerciseRepository,
  sleep = wait,
}: SyncDeps = {}): Promise<SyncResult> {
  const seen = new Set<string>();
  let cursor: string | null = null;
  let imported = 0;
  let total = 0;

  for (let page = 0; page < EXERCISES_CONFIG.SYNC_MAX_PAGES; page++) {
    const result = await fetchPage(client, cursor, sleep);
    await repo.upsertMany(result.items);
    imported += result.items.length;
    total = result.total;
    cursor = result.nextCursor;

    if (!cursor) return { imported, total };
    if (seen.has(cursor)) {
      throw new ExerciseDbError('ExerciseDB repitió un cursor: la paginación no avanza');
    }
    seen.add(cursor);
    await sleep(EXERCISES_CONFIG.SYNC_DELAY_MS);
  }

  throw new ExerciseDbError('La importación superó el máximo de páginas');
}

/**
 * Se llama al arrancar la API: importa solo si faltan ejercicios. Compara contra el total que
 * informa ExerciseDB, así una importación cortada a la mitad se completa en el próximo arranque.
 */
export async function importExercisesIfMissing(deps: SyncDeps = {}): Promise<void> {
  const repo = deps.repo ?? exerciseRepository;
  try {
    const client = deps.client ?? exerciseDbClient;
    const cached = await repo.count();
    const { total } = await fetchPage(client, null, deps.sleep ?? wait);
    if (cached >= total) return;
    logger.info({ cached, total }, 'Importando el catálogo de ExerciseDB');
    const result = await syncExercises({ ...deps, repo });
    logger.info({ ...result }, 'Catálogo de ExerciseDB importado');
  } catch (err) {
    // Lo guardado hasta acá sirve; se reintenta en el próximo arranque.
    logger.error({ err }, 'No se pudo importar el catálogo de ExerciseDB');
  }
}
