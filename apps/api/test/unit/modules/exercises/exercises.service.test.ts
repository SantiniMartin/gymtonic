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
    searchExercises: ReturnType<typeof vi.fn>;
    getExerciseById: ReturnType<typeof vi.fn>;
    getFilters: ReturnType<typeof vi.fn>;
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
      searchExercises: vi.fn(),
      getExerciseById: vi.fn(),
      getFilters: vi.fn(),
    };
    service = new ExerciseService(
      repo as unknown as ExerciseRepository,
      client as unknown as ExerciseDbClient,
    );
  });

  describe('list', () => {
    it('consulta ExerciseDB y hace upsert en ExerciseCache', async () => {
      client.searchExercises.mockResolvedValue({ items: [remoteBench], total: 1 });
      repo.upsertMany.mockResolvedValue([makeCached(new Date())]);

      const query = ListExercisesQueryDto.fromQuery({ search: 'bench', page: '1', pageSize: '10' });
      const result = await service.list(query);

      expect(client.searchExercises).toHaveBeenCalledWith({
        search: 'bench',
        bodyPart: undefined,
        equipment: undefined,
        target: undefined,
        offset: 0,
        limit: 10,
      });
      expect(repo.upsertMany).toHaveBeenCalledWith([remoteBench]);
      expect(repo.searchCached).not.toHaveBeenCalled();
      expect(result.total).toBe(1);
      expect(result.items[0]?.externalId).toBe('EIeI8Vf');
    });

    it('si ExerciseDB cae responde desde ExerciseCache', async () => {
      client.searchExercises.mockRejectedValue(new ExerciseDbError('Service down', 503));
      repo.searchCached.mockResolvedValue({ items: [makeCached(new Date())], total: 1 });

      const query = ListExercisesQueryDto.fromQuery({ bodyPart: 'chest' });
      const result = await service.list(query);

      expect(repo.upsertMany).not.toHaveBeenCalled();
      expect(repo.searchCached).toHaveBeenCalledWith({
        search: undefined,
        bodyPart: 'chest',
        equipment: undefined,
        target: undefined,
        skip: 0,
        take: 20,
      });
      expect(result.items).toHaveLength(1);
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
      expect(result.name).toBe('barbell bench press');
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
    it('cachea las listas en memoria durante el TTL y evita llamadas repetidas', async () => {
      client.getFilters.mockResolvedValue({
        bodyParts: ['chest'],
        equipments: ['barbell'],
        targetMuscles: ['pectorals'],
      });

      const first = await service.getFilters();
      const second = await service.getFilters();

      expect(client.getFilters).toHaveBeenCalledOnce();
      expect(first).toEqual(second);
    });

    it('si ExerciseDB cae sin caché en memoria, construye los filtros desde ExerciseCache', async () => {
      client.getFilters.mockRejectedValue(new ExerciseDbError('Down', 503));
      repo.getDistinctFiltersFromCache.mockResolvedValue({
        bodyParts: ['back', 'chest'],
        equipments: ['barbell', 'cable'],
        targetMuscles: ['lats', 'pectorals'],
      });

      const filters = await service.getFilters();

      expect(repo.getDistinctFiltersFromCache).toHaveBeenCalledOnce();
      expect(filters).toEqual({
        bodyParts: ['back', 'chest'],
        equipments: ['barbell', 'cable'],
        targetMuscles: ['lats', 'pectorals'],
      });
    });
  });
});
