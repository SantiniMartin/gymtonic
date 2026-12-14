import type { ExerciseCache } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EXERCISES_CONFIG } from '../../../../src/config/exercises.js';
import {
  ExerciseDbError,
  type ExerciseDbClient,
  type ExternalExercise,
} from '../../../../src/modules/exercises/exercisedb.client.js';
import { ListExercisesQueryDto } from '../../../../src/modules/exercises/exercises.dto.js';
import type { ExerciseRepository } from '../../../../src/modules/exercises/exercises.repository.js';
import { ExerciseService } from '../../../../src/modules/exercises/exercises.service.js';

const remoteBench: ExternalExercise = {
  externalId: 'EIeI8Vf',
  name: 'barbell bench press',
  gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
  targetMuscles: ['pectorals'],
  bodyParts: ['chest'],
  equipments: ['barbell'],
  secondaryMuscles: ['triceps'],
  instructions: ['Step:1 Acostate en el banco.'],
};

function makeCached(fetchedAt: Date, overrides: Partial<ExerciseCache> = {}): ExerciseCache {
  return {
    externalId: remoteBench.externalId,
    name: remoteBench.name,
    gifUrl: remoteBench.gifUrl,
    targetMuscles: remoteBench.targetMuscles,
    bodyParts: remoteBench.bodyParts,
    equipments: remoteBench.equipments,
    secondaryMuscles: remoteBench.secondaryMuscles,
    instructions: remoteBench.instructions,
    fetchedAt,
    ...overrides,
  };
}

describe('ExerciseService', () => {
  let repo: {
    findByExternalId: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
    upsertMany: ReturnType<typeof vi.fn>;
    searchCached: ReturnType<typeof vi.fn>;
    getDistinctFiltersFromCache: ReturnType<typeof vi.fn>;
  };
  let client: {
    getExerciseById: ReturnType<typeof vi.fn>;
  };
  let service: ExerciseService;

  beforeEach(() => {
    repo = {
      findByExternalId: vi.fn(),
      upsert: vi.fn(),
      upsertMany: vi.fn(),
      searchCached: vi.fn(),
      getDistinctFiltersFromCache: vi.fn(),
    };
    client = {
      getExerciseById: vi.fn(),
    };
    service = new ExerciseService(
      repo as unknown as ExerciseRepository,
      client as unknown as ExerciseDbClient,
    );
  });

  describe('list', () => {
    it('busca en la base con filtros y paginación, sin llamar a ExerciseDB', async () => {
      repo.searchCached.mockResolvedValue({ items: [makeCached(new Date())], total: 21 });

      const query = ListExercisesQueryDto.fromQuery({
        search: 'bench',
        bodyPart: 'Chest',
        page: '3',
        pageSize: '10',
      });
      const result = await service.list(query);

      expect(repo.searchCached).toHaveBeenCalledWith({
        search: 'bench',
        bodyPart: 'chest',
        equipment: undefined,
        target: undefined,
        skip: 20,
        take: 10,
      });
      expect(client.getExerciseById).not.toHaveBeenCalled();
      expect(result).toMatchObject({ total: 21, page: 3, pageSize: 10 });
      expect(result.items[0]?.externalId).toBe('EIeI8Vf');
    });
  });

  describe('getById', () => {
    it('devuelve desde caché sin llamar a ExerciseDB cuando fetchedAt está vigente', async () => {
      repo.findByExternalId.mockResolvedValue(makeCached(new Date()));

      const result = await service.getById('EIeI8Vf');

      expect(client.getExerciseById).not.toHaveBeenCalled();
      expect(repo.upsert).not.toHaveBeenCalled();
      expect(result.externalId).toBe('EIeI8Vf');
    });

    it('refresca desde ExerciseDB y hace upsert cuando fetchedAt superó el TTL', async () => {
      const staleDate = new Date(Date.now() - EXERCISES_CONFIG.CACHE_TTL_MS - 60_000);
      repo.findByExternalId.mockResolvedValue(makeCached(staleDate, { name: 'nombre viejo' }));
      client.getExerciseById.mockResolvedValue(remoteBench);
      repo.upsert.mockResolvedValue(makeCached(new Date()));

      const result = await service.getById('EIeI8Vf');

      expect(client.getExerciseById).toHaveBeenCalledWith('EIeI8Vf');
      expect(repo.upsert).toHaveBeenCalledWith(remoteBench);
      expect(result.name).toBe('Press de banca con barra');
    });

    it('si ExerciseDB está caído y hay copia vencida en caché, responde con la caché', async () => {
      const staleDate = new Date(Date.now() - EXERCISES_CONFIG.CACHE_TTL_MS - 60_000);
      repo.findByExternalId.mockResolvedValue(makeCached(staleDate));
      client.getExerciseById.mockRejectedValue(new ExerciseDbError('Timeout'));

      const result = await service.getById('EIeI8Vf');

      expect(result.externalId).toBe('EIeI8Vf');
      expect(repo.upsert).not.toHaveBeenCalled();
    });

    it('lanza 404 si no existe en caché ni en ExerciseDB', async () => {
      repo.findByExternalId.mockResolvedValue(null);
      client.getExerciseById.mockResolvedValue(null);

      await expect(service.getById('no-existe')).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    });

    it('lanza 503 si no está en caché y ExerciseDB está caído', async () => {
      repo.findByExternalId.mockResolvedValue(null);
      client.getExerciseById.mockRejectedValue(new ExerciseDbError('Down', 503));

      await expect(service.getById('EIeI8Vf')).rejects.toMatchObject({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('getFilters', () => {
    it('arma las listas con lo que hay en el catálogo', async () => {
      const filters = {
        bodyParts: ['back', 'chest'],
        equipments: ['barbell', 'cable'],
        targetMuscles: ['lats', 'pectorals'],
      };
      repo.getDistinctFiltersFromCache.mockResolvedValue(filters);

      await expect(service.getFilters()).resolves.toEqual(filters);
    });
  });
});
