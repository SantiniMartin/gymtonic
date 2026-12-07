import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { scheduleRepository } from '../schedules/schedules.repository.js';
import { ListTrainersQueryDto, TrainerResponseDto } from './trainers.dto.js';
import { isTrainerCompatible } from './trainers.compatibility.js';
import { trainerRepository } from './trainers.repository.js';

/**
 * Lógica de negocio de entrenadores.
 * Recibe DTOs de entrada, usa el repository y devuelve DTOs de salida.
 * No sabe nada de Express (req/res) ni de Prisma.
 */
export class TrainerService {
  /**
   * Lista los entrenadores activos. Con `compatibleWithMySchedule`, deja solo los que
   * cubren los horarios del alumno `memberId`.
   */
  async list(
    query: ListTrainersQueryDto,
    memberId?: string,
  ): Promise<PaginatedResponseDto<TrainerResponseDto>> {
    if (query.compatibleWithMySchedule && memberId) {
      return this.listCompatible(query, memberId);
    }

    const { items, total } = await trainerRepository.findActive({
      search: query.search,
      skip: query.pagination.skip,
      take: query.pagination.pageSize,
    });

    return {
      items: items.map(TrainerResponseDto.fromEntity),
      total,
      page: query.pagination.page,
      pageSize: query.pagination.pageSize,
    };
  }

  async getById(id: string): Promise<TrainerResponseDto> {
    const trainer = await trainerRepository.findActiveById(id);
    if (!trainer) throw HttpError.notFound('Entrenador no encontrado');
    return TrainerResponseDto.fromEntity(trainer);
  }

  /** Filtra en memoria (hay pocos entrenadores) y pagina el resultado. */
  private async listCompatible(
    query: ListTrainersQueryDto,
    memberId: string,
  ): Promise<PaginatedResponseDto<TrainerResponseDto>> {
    const [{ items }, schedules] = await Promise.all([
      trainerRepository.findActive({ search: query.search }),
      scheduleRepository.findByMember(memberId),
    ]);

    const compatible = items.filter((trainer) =>
      isTrainerCompatible(trainer.trainerProfile?.availability ?? [], schedules),
    );

    const { skip, pageSize, page } = query.pagination;
    return {
      items: compatible.slice(skip, skip + pageSize).map(TrainerResponseDto.fromEntity),
      total: compatible.length,
      page,
      pageSize,
    };
  }
}

export const trainerService = new TrainerService();
