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

export class ExerciseService {
  constructor(
    private readonly repo: ExerciseRepository = exerciseRepository,
    private readonly client: ExerciseDbClient = exerciseDbClient,
  ) {}

  private isFresh(fetchedAt: Date, ttlMs: number = EXERCISES_CONFIG.CACHE_TTL_MS): boolean {
    return Date.now() - fetchedAt.getTime() < ttlMs;
  }

  /**
   * Busca en `ExerciseCache`, que tiene el catálogo importado de ExerciseDB (ver
   * `exercises.sync`). No depende del servicio externo al momento de la consulta.
   */
  async list(query: ListExercisesQueryDto): Promise<PaginatedResponseDto<ExerciseResponseDto>> {
    const { items, total } = await this.repo.searchCached({
      search: query.search,
      bodyPart: query.bodyPart,
      equipment: query.equipment,
      target: query.target,
      skip: query.pagination.skip,
      take: query.pagination.pageSize,
    });

    return {
      items: items.map(ExerciseResponseDto.fromEntity),
      total,
      page: query.pagination.page,
      pageSize: query.pagination.pageSize,
    };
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

  /** Listas de `bodyParts`, `equipments` y `targetMuscles` presentes en el catálogo. */
  async getFilters(): Promise<ExerciseFiltersResponseDto> {
    const { bodyParts, equipments, targetMuscles } = await this.repo.getDistinctFiltersFromCache();
    return new ExerciseFiltersResponseDto(bodyParts, equipments, targetMuscles);
  }
}

export const exerciseService = new ExerciseService();
