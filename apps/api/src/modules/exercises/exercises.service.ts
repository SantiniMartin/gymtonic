import { EXERCISES_CONFIG } from '../../config/exercises.js';
import { HttpError } from '../../lib/http-error.js';
import { logger } from '../../lib/logger.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { exerciseDbClient, type ExerciseDbClient } from './exercisedb.client.js';
import {
  ExerciseFiltersResponseDto,
  ExerciseResponseDto,
  type ListExercisesQueryDto,
} from './exercises.dto.js';
import { exerciseRepository, type ExerciseRepository } from './exercises.repository.js';

interface FiltersCacheEntry {
  data: ExerciseFiltersResponseDto;
  fetchedAt: number;
}

export class ExerciseService {
  private filtersCache: FiltersCacheEntry | null = null;

  constructor(
    private readonly repo: ExerciseRepository = exerciseRepository,
    private readonly client: ExerciseDbClient = exerciseDbClient,
  ) {}

  private isFresh(fetchedAt: Date, ttlMs: number = EXERCISES_CONFIG.CACHE_TTL_MS): boolean {
    return Date.now() - fetchedAt.getTime() < ttlMs;
  }

  /** Limpia la caché en memoria de filtros (útil en tests). */
  clearFiltersCache(): void {
    this.filtersCache = null;
  }

  /**
   * Busca ejercicios en ExerciseDB, los guarda/actualiza en `ExerciseCache` y pagina.
   * Si ExerciseDB falla o no responde, responde buscando directamente en `ExerciseCache`.
   */
  async list(query: ListExercisesQueryDto): Promise<PaginatedResponseDto<ExerciseResponseDto>> {
    try {
      const remote = await this.client.searchExercises({
        search: query.search,
        bodyPart: query.bodyPart,
        equipment: query.equipment,
        target: query.target,
        offset: query.pagination.skip,
        limit: query.pagination.pageSize,
      });

      const saved = await this.repo.upsertMany(remote.items);

      return {
        items: saved.map(ExerciseResponseDto.fromEntity),
        total: remote.total,
        page: query.pagination.page,
        pageSize: query.pagination.pageSize,
      };
    } catch (err) {
      logger.warn({ err }, 'ExerciseDB falló al listar ejercicios; respondiendo desde caché');

      const cached = await this.repo.searchCached({
        search: query.search,
        bodyPart: query.bodyPart,
        equipment: query.equipment,
        target: query.target,
        skip: query.pagination.skip,
        take: query.pagination.pageSize,
      });

      return {
        items: cached.items.map(ExerciseResponseDto.fromEntity),
        total: cached.total,
        page: query.pagination.page,
        pageSize: query.pagination.pageSize,
      };
    }
  }

  /**
   * Obtiene un ejercicio por su `externalId`:
   * - Si está en caché y su `fetchedAt` está vigente → devuelve desde caché sin llamar a ExerciseDB.
   * - Si no está o `fetchedAt` venció → consulta ExerciseDB y hace upsert en `ExerciseCache`.
   * - Si ExerciseDB falla y hay copia en caché (aunque esté vencida) → devuelve la copia en caché.
   */
  async getById(externalId: string): Promise<ExerciseResponseDto> {
    const cached = await this.repo.findByExternalId(externalId);
    if (cached && this.isFresh(cached.fetchedAt)) {
      return ExerciseResponseDto.fromEntity(cached);
    }

    try {
      const remote = await this.client.getExerciseById(externalId);
      if (!remote) {
        if (cached) return ExerciseResponseDto.fromEntity(cached);
        throw HttpError.notFound('Ejercicio no encontrado');
      }

      const saved = await this.repo.upsert(remote);
      return ExerciseResponseDto.fromEntity(saved);
    } catch (err) {
      if (err instanceof HttpError) throw err;

      logger.warn(
        { err, externalId },
        'ExerciseDB falló al consultar detalle; usando fallback de caché',
      );

      if (cached) {
        return ExerciseResponseDto.fromEntity(cached);
      }

      throw HttpError.serviceUnavailable(
        'ExerciseDB no está disponible y el ejercicio no se encuentra en caché',
      );
    }
  }

  /**
   * Devuelve las listas de `bodyParts`, `equipments` y `targetMuscles` para filtros.
   * Cachea en memoria con TTL y, si ExerciseDB cae, arma las listas desde `ExerciseCache`.
   */
  async getFilters(): Promise<ExerciseFiltersResponseDto> {
    if (
      this.filtersCache &&
      Date.now() - this.filtersCache.fetchedAt < EXERCISES_CONFIG.FILTERS_TTL_MS
    ) {
      return this.filtersCache.data;
    }

    try {
      const remote = await this.client.getFilters();
      const dto = new ExerciseFiltersResponseDto(
        remote.bodyParts,
        remote.equipments,
        remote.targetMuscles,
      );
      this.filtersCache = { data: dto, fetchedAt: Date.now() };
      return dto;
    } catch (err) {
      logger.warn({ err }, 'ExerciseDB falló al consultar filtros; usando fallback de caché');

      if (this.filtersCache) {
        return this.filtersCache.data;
      }

      const fallback = await this.repo.getDistinctFiltersFromCache();
      return new ExerciseFiltersResponseDto(
        fallback.bodyParts,
        fallback.equipments,
        fallback.targetMuscles,
      );
    }
  }
}

export const exerciseService = new ExerciseService();
