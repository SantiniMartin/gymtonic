import { describe, expect, it, vi } from 'vitest';
import { EXERCISES_CONFIG } from '../../../../src/config/exercises.js';
import { ExerciseDbError } from '../../../../src/modules/exercises/exercisedb.client.js';
import {
  importExercisesIfMissing,
  syncExercises,
} from '../../../../src/modules/exercises/exercises.sync.js';

const item = (externalId: string) => ({
  externalId,
  name: externalId,
  gifUrl: null,
  targetMuscles: [],
  bodyParts: [],
  equipments: [],
  secondaryMuscles: [],
  instructions: [],
});

const page = (ids: string[], nextCursor: string | null) => ({
  items: ids.map(item),
  total: 3,
  nextCursor,
});

function deps(cached = 0) {
  return {
    client: { listExercises: vi.fn() },
    repo: { upsertMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(cached) },
    sleep: vi.fn().mockResolvedValue(undefined),
  };
}

describe('syncExercises', () => {
  it('recorre todas las páginas por cursor y las guarda', async () => {
    const d = deps();
    d.client.listExercises
      .mockResolvedValueOnce(page(['a', 'b'], 'b'))
      .mockResolvedValueOnce(page(['c'], null));

    await expect(syncExercises(d)).resolves.toEqual({ imported: 3, total: 3 });

    expect(d.client.listExercises.mock.calls).toEqual([[null], ['b']]);
    expect(d.repo.upsertMany).toHaveBeenCalledTimes(2);
  });

  it('reintenta ante un 429 con espera creciente', async () => {
    const d = deps();
    d.client.listExercises
      .mockRejectedValueOnce(new ExerciseDbError('límite', 429))
      .mockRejectedValueOnce(new ExerciseDbError('timeout'))
      .mockResolvedValueOnce(page(['a'], null));

    await expect(syncExercises(d)).resolves.toMatchObject({ imported: 1 });

    const base = EXERCISES_CONFIG.SYNC_RETRY_BASE_MS;
    expect(d.sleep.mock.calls).toEqual([[base], [base * 2]]);
  });

  it('no reintenta un error definitivo y abandona tras el máximo de intentos', async () => {
    const d = deps();
    d.client.listExercises.mockRejectedValue(new ExerciseDbError('no existe', 404));
    await expect(syncExercises(d)).rejects.toThrow('no existe');
    expect(d.client.listExercises).toHaveBeenCalledOnce();

    d.client.listExercises.mockClear().mockRejectedValue(new ExerciseDbError('caído', 503));
    await expect(syncExercises(d)).rejects.toThrow('caído');
    expect(d.client.listExercises).toHaveBeenCalledTimes(EXERCISES_CONFIG.SYNC_MAX_ATTEMPTS);
  });

  it('corta si la paginación repite un cursor', async () => {
    const d = deps();
    d.client.listExercises.mockResolvedValue(page(['a'], 'a'));

    await expect(syncExercises(d)).rejects.toThrow('repitió un cursor');
    expect(d.client.listExercises).toHaveBeenCalledTimes(2);
  });
});

describe('importExercisesIfMissing', () => {
  it('no importa si el catálogo ya tiene todos los ejercicios', async () => {
    const d = deps(3);
    d.client.listExercises.mockResolvedValue(page(['a'], 'a'));

    await importExercisesIfMissing(d);

    expect(d.client.listExercises).toHaveBeenCalledOnce();
    expect(d.repo.upsertMany).not.toHaveBeenCalled();
  });

  it('completa un catálogo a medio importar', async () => {
    const d = deps(2);
    d.client.listExercises.mockResolvedValue(page(['a', 'b', 'c'], null));

    await importExercisesIfMissing(d);

    expect(d.repo.upsertMany).toHaveBeenCalledOnce();
  });

  it('no propaga los errores (no debe tirar la API)', async () => {
    const d = deps(8);
    d.client.listExercises.mockRejectedValue(new ExerciseDbError('no existe', 404));

    await expect(importExercisesIfMissing(d)).resolves.toBeUndefined();
    expect(d.repo.upsertMany).not.toHaveBeenCalled();
  });
});
